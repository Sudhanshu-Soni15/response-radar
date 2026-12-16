import assert from "node:assert/strict";
import test from "node:test";
import { createApp, parseComparisonPayload } from "./server.js";
import { compareResponses } from "./comparison.js";
import { runSuite } from "./suite-runner.js";

// Helper to launch an ephemeral test server instance
async function withServer({ databaseConnected = () => true, initialRecords = [] } = {}, run) {
  const records = [...initialRecords];
  let nextId = 1;
  const model = {
    async create(value) {
      const record = { ...value, _id: `cmp-${nextId++}`, createdAt: new Date().toISOString() };
      records.push(record);
      return record;
    },
    find() {
      return {
        sort() { return this; },
        limit() { return this; },
        async lean() { return [...records].reverse(); },
      };
    },
    async deleteMany() {
      const count = records.length;
      records.length = 0;
      return { deletedCount: count };
    },
  };

  const app = createApp({
    model,
    databaseConnected,
    performLiveRequest: async () => ({
      status: 200,
      statusText: "OK",
      headers: {},
      contentType: "application/json",
      body: "{}",
      size: 2,
      elapsed: 5,
    }),
  });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });

  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  try {
    await run(baseUrl);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

// ── Shared Fixtures ──────────────────────────────────────────────────────────

const fixtures = {
  nestedAndType: {
    baseline: {
      user: {
        id: 101,
        profile: { name: "Alice", age: 30, active: true },
        tags: ["admin", "staff"],
      },
      meta: { version: 1 },
    },
    latest: {
      user: {
        id: 101,
        profile: { name: "Alice", age: "30" }, // age type change (num → str), active removed
        tags: ["admin", "staff"],
        department: "Engineering", // department added
      },
      meta: { version: 2 }, // primitive value change only (should be ignored)
    },
  },

  uniqueIdArray: {
    baseline: {
      items: [
        { id: 1, name: "Item 1", stock: 10 },
        { id: 2, name: "Item 2", stock: 20 },
        { id: 3, name: "Item 3", stock: 30 },
      ],
    },
    latest: {
      items: [
        { id: 3, name: "Item 3", stock: 99 }, // reordered & ordinary value change
        { id: 1, name: "Item 1", stock: 10 },
        { id: 2, name: "Item 2", stock: 20 },
      ],
    },
  },

  nonIdArray: {
    baseline: { items: [{ name: "A", tag: "first" }, { name: "B" }] },
    latest: { items: [{ name: "A" }, { name: "B", tag: "second" }] },
  },

  optionalRules: {
    baseline: {
      id: 1,
      title: "Task",
      description: "Optional notes",
      assignedTo: "Bob",
    },
    latest: {
      id: 1,
      title: "Task",
      // description removed (optional per rule)
      // assignedTo removed (required by default)
    },
    validationRules: [
      { path: "description", type: "string", required: false },
      { path: "assignedTo", type: "string", required: true },
    ],
  },
};

// ── Tests ────────────────────────────────────────────────────────────────────

const jsonRoundTrip = (val) => JSON.parse(JSON.stringify(val));

test("1. Same baseline and response produce the same result across Live API and Test Suite paths", async () => {
  const { baseline, latest } = fixtures.nestedAndType;

  // Authoritative comparison from engine (round-tripped through JSON to match wire representation)
  const expectedResult = jsonRoundTrip(compareResponses(baseline, latest));

  // Test Suite path (suite-runner)
  const contracts = [
    {
      id: "contract-1",
      name: "User API",
      url: "https://api.example.com/user",
      baseline,
      validationRules: null,
    },
  ];
  const suiteResult = await runSuite(contracts, async () => ({
    status: 200,
    statusText: "OK",
    headers: { "content-type": "application/json" },
    contentType: "application/json",
    body: JSON.stringify(latest),
    size: 100,
    elapsed: 10,
  }));

  const suiteStructuralChanges = jsonRoundTrip(suiteResult.results[0].structuralChanges);
  assert.deepEqual(suiteStructuralChanges, expectedResult);

  // Live API paths (via /api/compare and /api/comparisons)
  await withServer({}, async (baseUrl) => {
    // Live API local mode / fallback path
    const compareRes = await fetch(`${baseUrl}/api/compare`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ baseline, latest }),
    });
    assert.equal(compareRes.status, 200);
    const compareData = await compareRes.json();
    assert.equal(compareData.success, true);
    assert.deepEqual({ changes: compareData.changes, summary: compareData.summary }, expectedResult);

    // Live API connected / persistence path
    const comparisonsRes = await fetch(`${baseUrl}/api/comparisons`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "User API live test",
        source: "Live API comparison",
        baseline,
        latest,
      }),
    });
    assert.equal(comparisonsRes.status, 201);
    const comparisonsData = await comparisonsRes.json();
    assert.equal(comparisonsData.success, true);
    assert.deepEqual(comparisonsData.comparison.result, expectedResult);

    // Verify all three paths match exactly
    assert.deepEqual(suiteStructuralChanges, { changes: compareData.changes, summary: compareData.summary });
    assert.deepEqual(suiteStructuralChanges, comparisonsData.comparison.result);
  });
});

test("2. Nested fields and type changes are reported consistently across all paths", async () => {
  const { baseline, latest } = fixtures.nestedAndType;
  const engineResult = jsonRoundTrip(compareResponses(baseline, latest));

  await withServer({}, async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/compare`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ baseline, latest }),
    });
    const data = await res.json();
    assert.deepEqual(data.changes, engineResult.changes);

    const typeChanges = data.changes.filter((c) => c.kind === "type_changed");
    assert.equal(typeChanges.length, 1);
    assert.equal(typeChanges[0].path, "user.profile.age");
    assert.equal(typeChanges[0].message, "number → string");
    assert.equal(typeChanges[0].severity, "breaking");

    const addedFields = data.changes.filter((c) => c.kind === "added");
    assert.equal(addedFields.length, 1);
    assert.equal(addedFields[0].path, "user.department");
    assert.equal(addedFields[0].severity, "non-breaking");

    const removedFields = data.changes.filter((c) => c.kind === "removed");
    assert.equal(removedFields.length, 1);
    assert.equal(removedFields[0].path, "user.profile.active");
    assert.equal(removedFields[0].severity, "breaking");
  });
});

test("3. Arrays with unique IDs are matched correctly across both paths", async () => {
  const { baseline, latest } = fixtures.uniqueIdArray;
  const engineResult = jsonRoundTrip(compareResponses(baseline, latest));
  assert.equal(engineResult.changes.length, 0);
  assert.equal(engineResult.summary.unchanged, true);

  // Test Suite path
  const contracts = [
    {
      id: "contract-items",
      name: "Items API",
      url: "https://api.example.com/items",
      baseline,
    },
  ];
  const suiteResult = await runSuite(contracts, async () => ({
    status: 200,
    statusText: "OK",
    headers: { "content-type": "application/json" },
    contentType: "application/json",
    body: JSON.stringify(latest),
    size: 100,
    elapsed: 5,
  }));
  assert.equal(suiteResult.results[0].structuralStatus, "passed");
  assert.deepEqual(jsonRoundTrip(suiteResult.results[0].structuralChanges), engineResult);

  // Live API path
  await withServer({}, async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/compare`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ baseline, latest }),
    });
    const data = await res.json();
    assert.equal(data.changes.length, 0);
    assert.equal(data.summary.unchanged, true);
    assert.deepEqual({ changes: data.changes, summary: data.summary }, engineResult);
  });
});

test("4. Arrays without suitable IDs use index-based fallback consistently", async () => {
  const { baseline, latest } = fixtures.nonIdArray;
  const engineResult = jsonRoundTrip(compareResponses(baseline, latest));
  assert.equal(engineResult.changes.length > 0, true);

  // Test Suite path
  const contracts = [
    {
      id: "contract-non-id",
      name: "Non-ID API",
      url: "https://api.example.com/non-id",
      baseline,
    },
  ];
  const suiteResult = await runSuite(contracts, async () => ({
    status: 200,
    statusText: "OK",
    headers: { "content-type": "application/json" },
    contentType: "application/json",
    body: JSON.stringify(latest),
    size: 50,
    elapsed: 5,
  }));
  assert.deepEqual(jsonRoundTrip(suiteResult.results[0].structuralChanges), engineResult);

  // Live API path
  await withServer({}, async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/compare`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ baseline, latest }),
    });
    const data = await res.json();
    assert.deepEqual({ changes: data.changes, summary: data.summary }, engineResult);
  });
});

test("5. Optional-field removal retains non-breaking severity across both Live API and Test Suite paths", async () => {
  const { baseline, latest, validationRules } = fixtures.optionalRules;

  // Direct engine result
  const expectedResult = jsonRoundTrip(compareResponses(baseline, latest, validationRules));

  const descChange = expectedResult.changes.find((c) => c.path === "description");
  assert.ok(descChange);
  assert.equal(descChange.severity, "non-breaking");

  const assignChange = expectedResult.changes.find((c) => c.path === "assignedTo");
  assert.ok(assignChange);
  assert.equal(assignChange.severity, "breaking");

  // Test Suite path
  const contracts = [
    {
      id: "contract-opt",
      name: "Tasks API",
      url: "https://api.example.com/tasks",
      baseline,
      validationRules,
    },
  ];
  const suiteResult = await runSuite(contracts, async () => ({
    status: 200,
    statusText: "OK",
    headers: { "content-type": "application/json" },
    contentType: "application/json",
    body: JSON.stringify(latest),
    size: 50,
    elapsed: 5,
  }));
  assert.deepEqual(jsonRoundTrip(suiteResult.results[0].structuralChanges), expectedResult);

  // Live API paths
  await withServer({}, async (baseUrl) => {
    // /api/compare
    const compareRes = await fetch(`${baseUrl}/api/compare`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ baseline, latest, validationRules }),
    });
    const compareData = await compareRes.json();
    assert.deepEqual({ changes: compareData.changes, summary: compareData.summary }, expectedResult);

    // /api/comparisons
    const comparisonsRes = await fetch(`${baseUrl}/api/comparisons`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Optional rules check",
        source: "Live API comparison",
        baseline,
        latest,
        validationRules,
      }),
    });
    const comparisonsData = await comparisonsRes.json();
    assert.deepEqual(comparisonsData.comparison.result, expectedResult);
  });
});

test("6. The result displayed in Live API matches the result persisted by the backend", async () => {
  const { baseline, latest } = fixtures.nestedAndType;

  await withServer({}, async (baseUrl) => {
    const postRes = await fetch(`${baseUrl}/api/comparisons`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Persistence parity check",
        source: "Live API comparison",
        baseline,
        latest,
      }),
    });
    const postData = await postRes.json();
    assert.equal(postRes.status, 201);
    const displayedResult = postData.comparison.result;

    // Retrieve the persisted record from the database
    const getRes = await fetch(`${baseUrl}/api/comparisons`);
    const getData = await getRes.json();
    assert.equal(getData.comparisons.length, 1);
    const persistedResult = getData.comparisons[0].result;

    // The displayed and persisted results must be identical
    assert.deepEqual(displayedResult, persistedResult);
  });
});

test("7. Backend errors do not leave an old comparison result displayed as current", async () => {
  await withServer({}, async (baseUrl) => {
    // Missing baseline/latest returns 400
    const res1 = await fetch(`${baseUrl}/api/compare`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ baseline: { a: 1 } }), // missing latest
    });
    assert.equal(res1.status, 400);
    const data1 = await res1.json();
    assert.equal(data1.success, false);
    assert.ok(data1.error.includes("Both baseline and latest"));

    // Invalid JSON payload returns 400
    const res2 = await fetch(`${baseUrl}/api/compare`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ baseline: "{ invalid json", latest: {} }),
    });
    assert.equal(res2.status, 400);
    const data2 = await res2.json();
    assert.equal(data2.success, false);
    assert.ok(data2.error.includes("invalid JSON"));
  });

  // Database disconnected returns 503 for persistence endpoint
  await withServer({ databaseConnected: () => false }, async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/comparisons`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Test",
        source: "Live API",
        baseline: {},
        latest: {},
      }),
    });
    assert.equal(res.status, 503);
    const data = await res.json();
    assert.equal(data.success, false);
    assert.ok(data.error.includes("Database is unavailable"));
  });
});

test("8. Task 3.1: parseComparisonPayload validates validationRules consistently", () => {
  const base = { baseline: { a: 1 }, latest: { a: 2 } };

  // Omitted validationRules
  const omitted = parseComparisonPayload({ ...base });
  assert.equal(omitted.validationRules, null);

  // Null validationRules
  const nullRules = parseComparisonPayload({ ...base, validationRules: null });
  assert.equal(nullRules.validationRules, null);

  // Empty validationRules array
  const emptyRules = parseComparisonPayload({ ...base, validationRules: [] });
  assert.deepEqual(emptyRules.validationRules, []);

  // Non-array validationRules (string)
  assert.throws(
    () => parseComparisonPayload({ ...base, validationRules: "not-an-array" }),
    (err) => err.message.includes("Invalid validationRules: validationRules must be an array.")
  );

  // Non-array validationRules (object)
  assert.throws(
    () => parseComparisonPayload({ ...base, validationRules: { path: "a", type: "number" } }),
    (err) => err.message.includes("Invalid validationRules: validationRules must be an array.")
  );

  // Malformed rule entries (null entry)
  assert.throws(
    () => parseComparisonPayload({ ...base, validationRules: [null] }),
    (err) => err.message.includes("Invalid validationRules:") && err.message.includes("must be an object")
  );

  // Malformed rule entries (missing path)
  assert.throws(
    () => parseComparisonPayload({ ...base, validationRules: [{ type: "string" }] }),
    (err) => err.message.includes("Invalid validationRules:") && err.message.includes('missing required property "path"')
  );

  // Malformed rule entries (whitespace-only path)
  assert.throws(
    () => parseComparisonPayload({ ...base, validationRules: [{ path: "   ", type: "string" }] }),
    (err) => err.message.includes("Invalid validationRules:") && err.message.includes("whitespace-only")
  );

  // Malformed rule entries (missing type)
  assert.throws(
    () => parseComparisonPayload({ ...base, validationRules: [{ path: "a" }] }),
    (err) => err.message.includes("Invalid validationRules:") && err.message.includes('missing required property "type"')
  );

  // Malformed rule entries (invalid type)
  assert.throws(
    () => parseComparisonPayload({ ...base, validationRules: [{ path: "a", type: "invalid_type" }] }),
    (err) => err.message.includes("Invalid validationRules:") && err.message.includes("is not valid")
  );

  // Valid optional-field rules
  const valid = parseComparisonPayload({
    ...base,
    validationRules: [{ path: "a", type: "number", required: false }],
  });
  assert.equal(valid.validationRules.length, 1);
  assert.equal(valid.validationRules[0].path, "a");
});

test("9. Task 3.1: POST /api/compare and POST /api/comparisons reject malformed validationRules and accept valid ones", async () => {
  await withServer({}, async (baseUrl) => {
    const endpoints = ["/api/compare", "/api/comparisons"];

    for (const ep of endpoints) {
      // 1. Non-array validationRules returns 400
      const resNonArray = await fetch(`${baseUrl}${ep}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Test",
          baseline: { a: 1 },
          latest: { a: 2 },
          validationRules: "malformed",
        }),
      });
      assert.equal(resNonArray.status, 400, `${ep} should return 400 for string validationRules`);
      const dataNonArray = await resNonArray.json();
      assert.equal(dataNonArray.success, false);
      assert.ok(dataNonArray.error.includes("validationRules must be an array"));

      // 2. Malformed rule entry (missing type) returns 400
      const resMalformed = await fetch(`${baseUrl}${ep}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Test",
          baseline: { a: 1 },
          latest: { a: 2 },
          validationRules: [{ path: "a" }],
        }),
      });
      assert.equal(resMalformed.status, 400, `${ep} should return 400 for malformed rule entry`);
      const dataMalformed = await resMalformed.json();
      assert.equal(dataMalformed.success, false);
      assert.ok(dataMalformed.error.includes('missing required property "type"'));

      // 3. Null rule entry returns 400
      const resNullEntry = await fetch(`${baseUrl}${ep}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Test",
          baseline: { a: 1 },
          latest: { a: 2 },
          validationRules: [null],
        }),
      });
      assert.equal(resNullEntry.status, 400, `${ep} should return 400 for null rule entry`);
      const dataNullEntry = await resNullEntry.json();
      assert.equal(dataNullEntry.success, false);
      assert.ok(dataNullEntry.error.includes("must be an object"));

      // 4. Omitted validationRules succeeds
      const resOmitted = await fetch(`${baseUrl}${ep}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Test",
          baseline: { a: 1 },
          latest: { a: 2 },
        }),
      });
      assert.ok(resOmitted.status === 200 || resOmitted.status === 201, `${ep} should succeed for omitted rules`);

      // 5. Null validationRules succeeds
      const resNull = await fetch(`${baseUrl}${ep}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Test",
          baseline: { a: 1 },
          latest: { a: 2 },
          validationRules: null,
        }),
      });
      assert.ok(resNull.status === 200 || resNull.status === 201, `${ep} should succeed for null rules`);

      // 6. Empty array validationRules succeeds
      const resEmpty = await fetch(`${baseUrl}${ep}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Test",
          baseline: { a: 1 },
          latest: { a: 2 },
          validationRules: [],
        }),
      });
      assert.ok(resEmpty.status === 200 || resEmpty.status === 201, `${ep} should succeed for empty array rules`);

      // 7. Valid optional-field rules still produce non-breaking severity for removed optional fields
      const resOptional = await fetch(`${baseUrl}${ep}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Test Optional",
          baseline: { id: 1, optionalField: "opt" },
          latest: { id: 1 },
          validationRules: [{ path: "optionalField", type: "string", required: false }],
        }),
      });
      assert.ok(resOptional.status === 200 || resOptional.status === 201, `${ep} should succeed with optional rules`);
      const dataOptional = await resOptional.json();
      const resultObj = ep === "/api/comparisons" ? dataOptional.comparison.result : dataOptional;
      const optChange = resultObj.changes.find((c) => c.path === "optionalField");
      assert.ok(optChange, "Should report removal of optionalField");
      assert.equal(optChange.kind, "removed");
      assert.equal(optChange.severity, "non-breaking");
    }
  });
});
