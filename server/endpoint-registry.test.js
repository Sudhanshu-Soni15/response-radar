import assert from "node:assert/strict";
import test from "node:test";
import mongoose from "mongoose";
import { createApp } from "./server.js";
import { runSuite } from "./suite-runner.js";
import { normalizeEndpointUrl } from "./url-identity.js";
import { buildContractsAuditReport } from "./scripts/audit-contracts.js";
import { normalizeUrl as clientNormalizeUrl } from "../client/src/utils/formatters.js";

function makeObjectId() {
  return new mongoose.Types.ObjectId().toHexString();
}

function applyMockUpdate(doc, update) {
  const next = { ...doc };
  for (const [key, value] of Object.entries(update)) {
    if (key === "$inc") {
      for (const [f, delta] of Object.entries(value)) {
        next[f] = (typeof next[f] === "number" ? next[f] : 0) + delta;
      }
    } else if (key === "$set") {
      Object.assign(next, value);
    } else if (key === "$max") {
      for (const [f, maxVal] of Object.entries(value)) {
        next[f] = Math.max(typeof next[f] === "number" ? next[f] : -Infinity, maxVal);
      }
    } else {
      next[key] = value;
    }
  }
  next.updatedAt = new Date();
  return next;
}

function matchesFilter(doc, filter) {
  return Object.entries(filter).every(([k, v]) =>
    v === null ? (doc[k] === null || doc[k] === undefined) : String(doc[k]) === String(v),
  );
}

function makeContractModel(initial = []) {
  const store = [...initial];
  return {
    store,
    find(query = {}) {
      let matched = [...store];
      if (query._id?.$in) {
        const ids = query._id.$in.map(String);
        matched = matched.filter((doc) => ids.includes(String(doc._id)));
      }
      if (query.status) {
        matched = matched.filter((doc) => (doc.status || "active") === query.status);
      }
      return {
        sort() { return this; },
        limit(n) { matched = matched.slice(0, n); return this; },
        async lean() { return [...matched].reverse(); },
      };
    },
    async create(data) {
      const now = new Date();
      const doc = { _id: makeObjectId(), ...data, createdAt: now, updatedAt: now };
      store.push(doc);
      return doc;
    },
    findById(id) {
      const doc = store.find((item) => String(item._id) === String(id)) || null;
      return { async lean() { return doc; } };
    },
    findOneAndUpdate(filter, update) {
      const idx = store.findIndex((item) => matchesFilter(item, filter));
      if (idx === -1) return { async lean() { return null; } };
      store[idx] = applyMockUpdate(store[idx], update);
      return { async lean() { return store[idx]; } };
    },
    findByIdAndUpdate(id, update) {
      const idx = store.findIndex((item) => String(item._id) === String(id));
      if (idx === -1) return { async lean() { return null; } };
      store[idx] = applyMockUpdate(store[idx], update);
      return { async lean() { return store[idx]; } };
    },
    async findByIdAndDelete(id) {
      const idx = store.findIndex((item) => String(item._id) === String(id));
      if (idx === -1) return null;
      return store.splice(idx, 1)[0];
    },
  };
}

function makeBaselineVersionModel(initial = []) {
  const store = [...initial];
  return {
    store,
    async create(data) {
      const dup = store.some(
        (v) => String(v.endpointId) === String(data.endpointId) && v.version === data.version,
      );
      if (dup) {
        const err = new Error("Duplicate baseline version");
        err.code = 11000;
        throw err;
      }
      const doc = { _id: makeObjectId(), ...data, createdAt: new Date() };
      store.push(doc);
      return doc;
    },
    find(query = {}) {
      const matched = store.filter(
        (v) => !query.endpointId || String(v.endpointId) === String(query.endpointId),
      );
      return {
        sort() {
          return {
            async lean() { return [...matched].sort((a, b) => b.version - a.version); },
          };
        },
        async lean() { return [...matched]; },
      };
    },
    findOne(query = {}) {
      const doc = store.find((v) => matchesFilter(v, query)) || null;
      return { async lean() { return doc; } };
    },
  };
}

function makeSuiteModel(suites = []) {
  const store = [...suites];
  return {
    store,
    async create(data) {
      const now = new Date();
      const doc = { _id: makeObjectId(), ...data, createdAt: now, updatedAt: now };
      store.push(doc);
      return doc;
    },
    findById(id) {
      const doc = store.find((s) => String(s._id) === String(id)) || null;
      return { async lean() { return doc; } };
    },
    findByIdAndUpdate(id, update) {
      const idx = store.findIndex((s) => String(s._id) === String(id));
      if (idx === -1) return { async lean() { return null; } };
      store[idx] = { ...store[idx], ...update, updatedAt: new Date() };
      return { async lean() { return store[idx]; } };
    },
  };
}

function makeSuiteRunModel(initial = []) {
  const runs = [...initial];
  return {
    runs,
    async create(doc) {
      const created = { _id: makeObjectId(), ...doc, createdAt: new Date() };
      runs.push(created);
      return created;
    },
  };
}

function makeStubCheckRunModel() {
  const store = [];
  return {
    store,
    async create(doc) {
      const created = { _id: makeObjectId(), ...doc, createdAt: new Date() };
      store.push(created);
      return created;
    },
    async findOne(filter = {}) {
      return store.find((item) => Object.entries(filter).every(([k, v]) => String(item[k]) === String(v))) || null;
    },
  };
}

async function withServer({ contracts = [], versions = [], suites = [], runs = [], performLiveRequest } = {}, run) {
  const contractModel = makeContractModel(contracts);
  const baselineVersionModel = makeBaselineVersionModel(versions);
  const suiteModel = makeSuiteModel(suites);
  const suiteRunModel = makeSuiteRunModel(runs);
  const checkRunModel = makeStubCheckRunModel();
  const app = createApp({
    contractModel,
    baselineVersionModel,
    suiteModel,
    suiteRunModel,
    checkRunModel,
    databaseConnected: () => true,
    performLiveRequest: performLiveRequest || (async () => ({
      status: 200,
      statusText: "OK",
      headers: {},
      contentType: "application/json",
      body: JSON.stringify({ id: 1, name: "Ada" }),
      size: 22,
      elapsed: 12,
    })),
  });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  try {
    await run(`http://127.0.0.1:${server.address().port}`, contractModel.store, {
      suiteStore: suiteModel.store,
      runStore: suiteRunModel.runs,
    });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test("1 & 2. Legacy contracts serialize with default metadata and preserve IDs", async () => {
  const legacyId = makeObjectId();
  const legacy = {
    _id: legacyId,
    name: "Legacy Users",
    url: "https://API.Example.com:443/users/?page=1#top",
    baseline: { id: 1 },
    baselineStatus: 200,
    validationRules: null,
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    updatedAt: new Date("2026-01-02T00:00:00.000Z"),
  };

  await withServer({ contracts: [legacy] }, async (base) => {
    const res = await fetch(`${base}/api/contracts`);
    assert.equal(res.status, 200);
    const data = await res.json();
    const c = data.contracts[0];
    assert.equal(c.id, legacyId);
    assert.equal(c.endpointId, legacyId);
    assert.equal(c.method, "GET");
    assert.equal(c.status, "active");
    assert.equal(c.description, "");
    assert.equal(c.normalizedUrl, "https://api.example.com/users/?page=1");
    assert.equal(c.hasBaseline, true);
    assert.equal(c.baselineStatus, 200);
    assert.deepEqual(c.baseline, { id: 1 });
  });
});

test("3 & 4. Endpoint metadata is validated and unsupported HTTP methods are rejected", async () => {
  await withServer({}, async (base) => {
    const badMethod = await fetch(`${base}/api/contracts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Create", url: "https://api.example.com/users", method: "POST" }),
    });
    assert.equal(badMethod.status, 400);
    assert.match((await badMethod.json()).error, /Unsupported HTTP method/i);

    const badStatus = await fetch(`${base}/api/contracts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Bad Status", url: "https://api.example.com/users", status: "deleted" }),
    });
    assert.equal(badStatus.status, 400);

    const badDesc = await fetch(`${base}/api/contracts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Bad Desc", url: "https://api.example.com/users", description: 42 }),
    });
    assert.equal(badDesc.status, 400);

    const valid = await fetch(`${base}/api/contracts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Users",
        url: "https://api.example.com/users",
        method: "get",
        description: "Primary user list",
        status: "active",
      }),
    });
    assert.equal(valid.status, 201);
    const created = (await valid.json()).contract;
    assert.equal(created.method, "GET");
    assert.equal(created.description, "Primary user list");
    assert.equal(created.status, "active");

    // PUT validates metadata and keeps URL immutable
    const badPutMethod = await fetch(`${base}/api/contracts/${created.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ method: "DELETE" }),
    });
    assert.equal(badPutMethod.status, 400);

    const updated = await fetch(`${base}/api/contracts/${created.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        url: "https://mutated.example.com/other",
        description: "Updated description",
        status: "archived",
      }),
    });
    assert.equal(updated.status, 200);
    const updatedContract = (await updated.json()).contract;
    assert.equal(updatedContract.url, "https://api.example.com/users");
    assert.equal(updatedContract.description, "Updated description");
    assert.equal(updatedContract.status, "archived");
  });
});

test("5. Multiple contracts with the same normalized URL remain allowed", async () => {
  await withServer({}, async (base) => {
    const first = await fetch(`${base}/api/contracts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Users (Tenant A)", url: "https://api.example.com/users" }),
    });
    const second = await fetch(`${base}/api/contracts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Users (Tenant B)", url: "https://API.EXAMPLE.COM/users#frag" }),
    });
    assert.equal(first.status, 201);
    assert.equal(second.status, 201);
    const c1 = (await first.json()).contract;
    const c2 = (await second.json()).contract;
    assert.notEqual(c1.id, c2.id);
    assert.equal(c1.normalizedUrl, c2.normalizedUrl);

    const list = await (await fetch(`${base}/api/contracts`)).json();
    assert.equal(list.contracts.length, 2);
  });
});

test("6-9. Backend URL normalization matches Stage 0B.4.1 client normalizeUrl verbatim", () => {
  const samples = [
    "https://api.example.com",
    "https://api.example.com/",
    "https://API.Example.com:443/users",
    "http://api.example.com:80/users/",
    "https://api.example.com/users//",
    "https://api.example.com/users/?page=1",
    "https://api.example.com/users?page=1",
    "https://api.example.com/users/?next=/",
    "https://api.example.com/users/?next=",
    "https://api.example.com/items?a=1&b=2",
    "https://api.example.com/items?b=2&a=1",
    "https://api.example.com/items?tag=a&tag=b",
    "https://api.example.com/items?empty=",
    "https://api.example.com/users/1#profile",
    "https://api.example.com/users/1/#top",
    "not a url",
    "   ",
    "",
  ];
  for (const sample of samples) {
    assert.equal(
      normalizeEndpointUrl(sample),
      clientNormalizeUrl(sample),
      `Mismatch for ${JSON.stringify(sample)}`,
    );
  }
  assert.notEqual(
    normalizeEndpointUrl("https://api.example.com/users"),
    normalizeEndpointUrl("https://api.example.com/users/"),
  );
  assert.equal(
    normalizeEndpointUrl("https://api.example.com"),
    normalizeEndpointUrl("https://api.example.com/"),
  );
  assert.equal(
    normalizeEndpointUrl("https://api.example.com/users/1#a"),
    normalizeEndpointUrl("https://api.example.com/users/1#b"),
  );
});

test("10-13. Endpoints without baseline can be registered, cannot be compared/validated, and preserve existing baselines", async () => {
  await withServer({}, async (base) => {
    const reg = await fetch(`${base}/api/contracts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Draft Endpoint", url: "https://api.example.com/draft" }),
    });
    assert.equal(reg.status, 201);
    const draft = (await reg.json()).contract;
    assert.equal(draft.hasBaseline, false);
    assert.equal(draft.baseline, null);
    assert.equal(draft.baselineStatus, null);

    // Rejects primitive baseline on registration
    const prim = await fetch(`${base}/api/contracts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Bad", url: "https://api.example.com/bad", baseline: "primitive" }),
    });
    assert.equal(prim.status, 400);

    // No validation rules configured on draft endpoint → HTTP 200 explicit skipped result (not missing-baseline error, not passed: true)
    const valRes = await fetch(`${base}/api/contracts/${draft.id}/validate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ response: { id: 1 } }),
    });
    assert.equal(valRes.status, 200);
    const valData = await valRes.json();
    assert.equal(valData.success, true);
    assert.equal(valData.status, "skipped");
    assert.equal(valData.configured, false);
    assert.equal(valData.passed, null);
    assert.equal(valData.contractName, "Draft Endpoint");
    assert.match(valData.message, /No validation rules are configured/i);

    // Cannot compare against missing (null) baseline
    const cmpRes = await fetch(`${base}/api/compare`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ baseline: draft.baseline, latest: { id: 1 } }),
    });
    assert.equal(cmpRes.status, 400);

    // Approving baseline preserves contract ID and flips hasBaseline to true
    const approved = await fetch(`${base}/api/contracts/${draft.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ baseline: { id: 1, name: "Ada" }, baselineStatus: 200 }),
    });
    assert.equal(approved.status, 200);
    const approvedContract = (await approved.json()).contract;
    assert.equal(approvedContract.id, draft.id);
    assert.equal(approvedContract.hasBaseline, true);
    assert.deepEqual(approvedContract.baseline, { id: 1, name: "Ada" });
    assert.equal(approvedContract.baselineStatus, 200);

    // Even with an approved baseline, missing validation rules must return explicit skipped (never passed: true)
    const valAfter = await fetch(`${base}/api/contracts/${draft.id}/validate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ response: { id: 1, name: "Ada" } }),
    });
    assert.equal(valAfter.status, 200);
    const valAfterData = await valAfter.json();
    assert.equal(valAfterData.success, true);
    assert.equal(valAfterData.status, "skipped");
    assert.equal(valAfterData.configured, false);
    assert.equal(valAfterData.passed, null);
    assert.match(valAfterData.message, /No validation rules are configured/i);
  });
});

test("Stage 0C.1.1: baseline-free validation validates configured rules independently and rejects malformed rules or non-structured payloads", async () => {
  const rules = [
    { path: "id", type: "number", required: true, allowedValues: null, additionalFields: "allow", items: null },
    { path: "user", type: "object", required: false, allowedValues: null, additionalFields: "warn", items: null },
    { path: "user.nickname", type: "string", required: false, allowedValues: null, additionalFields: "allow", items: null },
  ];
  const baselineFreeValid = {
    _id: makeObjectId(),
    name: "No Baseline Valid Rules",
    url: "https://api.example.com/no-baseline",
    baseline: null,
    baselineStatus: null,
    validationRules: rules,
  };
  const emptyRulesDoc = {
    _id: makeObjectId(),
    name: "Empty Rules",
    url: "https://api.example.com/empty-rules",
    baseline: null,
    baselineStatus: null,
    validationRules: [],
  };
  const stringRulesDoc = {
    _id: makeObjectId(),
    name: "String Rules",
    url: "https://api.example.com/string-rules",
    baseline: null,
    baselineStatus: null,
    validationRules: "invalid",
  };
  const objectRulesDoc = {
    _id: makeObjectId(),
    name: "Object Rules",
    url: "https://api.example.com/object-rules",
    baseline: null,
    baselineStatus: null,
    validationRules: { path: "id", type: "number" },
  };
  const malformedEntryDoc = {
    _id: makeObjectId(),
    name: "Malformed Entry Rules",
    url: "https://api.example.com/malformed-entry",
    baseline: null,
    baselineStatus: null,
    validationRules: [{ path: "   ", type: "number" }],
  };

  await withServer(
    { contracts: [baselineFreeValid, emptyRulesDoc, stringRulesDoc, objectRulesDoc, malformedEntryDoc] },
    async (base) => {
      // Optional field omitted still passes; extra field produces warning severity
      const passRes = await fetch(`${base}/api/contracts/${baselineFreeValid._id}/validate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ response: { id: 10, user: { extra: "ok" } } }),
      });
      assert.equal(passRes.status, 200);
      const passData = await passRes.json();
      assert.equal(passData.success, true);
      assert.equal(passData.status, "warning");
      assert.equal(passData.configured, true);
      assert.equal(passData.passed, true);
      assert.equal(passData.summary.warnings, 1);
      assert.equal(passData.issues[0].severity, "warning");

      // Missing required field fails without requiring a baseline
      const failRes = await fetch(`${base}/api/contracts/${baselineFreeValid._id}/validate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ response: { user: { nickname: "Ada" } } }),
      });
      assert.equal(failRes.status, 200);
      const failData = await failRes.json();
      assert.equal(failData.success, true);
      assert.equal(failData.status, "failed");
      assert.equal(failData.configured, true);
      assert.equal(failData.passed, false);
      assert.ok(failData.issues.some((i) => i.path === "id" && i.rule === "required"));

      // Non-structured responses rejected with HTTP 400
      for (const badBody of ["text", 42, null, true]) {
        const res = await fetch(`${base}/api/contracts/${baselineFreeValid._id}/validate`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ response: badBody }),
        });
        assert.equal(res.status, 400, `Expected 400 for response=${JSON.stringify(badBody)}`);
        assert.match((await res.json()).error, /JSON object or array/i);
      }

      // Empty rules array returns HTTP 200 explicit skipped result, never passed: true
      const emptyRes = await fetch(`${base}/api/contracts/${emptyRulesDoc._id}/validate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ response: { id: 1 } }),
      });
      assert.equal(emptyRes.status, 200);
      const emptyData = await emptyRes.json();
      assert.equal(emptyData.success, true);
      assert.equal(emptyData.status, "skipped");
      assert.equal(emptyData.configured, false);
      assert.equal(emptyData.passed, null);
      assert.match(emptyData.message, /No validation rules are configured/i);

      // Malformed stored rules rejected instead of silently treated as []
      for (const badDoc of [stringRulesDoc, objectRulesDoc, malformedEntryDoc]) {
        const badRes = await fetch(`${base}/api/contracts/${badDoc._id}/validate`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ response: { id: 1 } }),
        });
        assert.equal(badRes.status, 400, `Expected 400 for ${badDoc.name}`);
        const badData = await badRes.json();
        assert.equal(badData.success, false);
        assert.match(badData.error, /Invalid validationRules/i);
      }
    },
  );
});

test("Stage 0C.1.1: suite runner executes validation rules independently when baseline is null without faking comparison", async () => {
  const cid = makeObjectId();
  const rules = [{ path: "id", type: "number", required: true, allowedValues: null, additionalFields: "allow", items: null }];

  const passRun = await runSuite(
    [{ id: cid, name: "Rules Only", url: "https://api.example.com/rules-only", baseline: null, validationRules: rules }],
    async () => ({ status: 200, statusText: "OK", headers: {}, contentType: "application/json", body: JSON.stringify({ id: 7 }), size: 8, elapsed: 5 }),
  );
  assert.equal(passRun.results[0].hasBaseline, false);
  assert.equal(passRun.results[0].structuralStatus, "skipped");
  assert.equal(passRun.results[0].structuralChanges, null);
  assert.equal(passRun.results[0].structuralSkipReason, "No approved baseline exists for this endpoint.");
  assert.equal(passRun.results[0].validationStatus, "passed");
  assert.equal(passRun.overallStatus, "passed");

  const failRun = await runSuite(
    [{ id: cid, name: "Rules Only", url: "https://api.example.com/rules-only", baseline: null, validationRules: rules }],
    async () => ({ status: 200, statusText: "OK", headers: {}, contentType: "application/json", body: JSON.stringify({ id: "wrong" }), size: 14, elapsed: 5 }),
  );
  assert.equal(failRun.results[0].structuralStatus, "skipped");
  assert.equal(failRun.results[0].structuralChanges, null);
  assert.equal(failRun.results[0].validationStatus, "failed");
  assert.equal(failRun.overallStatus, "failed");
});

test("Stage 0C.1.1: PUT /api/contracts/:id clears baselineStatus when baseline is null and preserves both when omitted", async () => {
  const id = makeObjectId();
  const initial = {
    _id: id,
    name: "Users",
    url: "https://api.example.com/users",
    baseline: { id: 1 },
    baselineStatus: 200,
    description: "Initial",
    status: "active",
    validationRules: null,
  };

  await withServer({ contracts: [initial] }, async (base, store) => {
    // 1. Updating unrelated metadata leaves baseline and baselineStatus intact
    const metaRes = await fetch(`${base}/api/contracts/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ description: "Updated desc" }),
    });
    assert.equal(metaRes.status, 200);
    assert.deepEqual(store[0].baseline, { id: 1 });
    assert.equal(store[0].baselineStatus, 200);

    // 2. Updating baseline without baselineStatus preserves existing baselineStatus
    const newBaseOnlyRes = await fetch(`${base}/api/contracts/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ baseline: { id: 2 } }),
    });
    assert.equal(newBaseOnlyRes.status, 200);
    assert.deepEqual(store[0].baseline, { id: 2 });
    assert.equal(store[0].baselineStatus, 200);

    // 3. Clearing baseline to null also clears stored baselineStatus to null
    const clearRes = await fetch(`${base}/api/contracts/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ baseline: null }),
    });
    assert.equal(clearRes.status, 200);
    const cleared = (await clearRes.json()).contract;
    assert.equal(cleared.baseline, null);
    assert.equal(cleared.baselineStatus, null);
    assert.equal(cleared.hasBaseline, false);
    assert.equal(store[0].baseline, null);
    assert.equal(store[0].baselineStatus, null);

    // 4. Re-approving baseline + baselineStatus works normally
    const approveRes = await fetch(`${base}/api/contracts/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ baseline: { id: 3 }, baselineStatus: 201 }),
    });
    assert.equal(approveRes.status, 200);
    assert.deepEqual(store[0].baseline, { id: 3 });
    assert.equal(store[0].baselineStatus, 201);

    // 5. Clearing baseline to null overrides a conflicting baselineStatus in the same payload
    const clearWithStatusRes = await fetch(`${base}/api/contracts/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ baseline: null, baselineStatus: 200 }),
    });
    assert.equal(clearWithStatusRes.status, 200);
    assert.equal(store[0].baseline, null);
    assert.equal(store[0].baselineStatus, null);
  });
});

test("14 & 15. Suite execution skips missing-baseline comparison cleanly without crashing baseline-equipped endpoints", async () => {
  const noBaseId = makeObjectId();
  const withBaseId = makeObjectId();
  const contracts = [
    { id: noBaseId, name: "Awaiting Baseline", url: "https://api.example.com/new", baseline: null, validationRules: null },
    { id: withBaseId, name: "Approved", url: "https://api.example.com/ok", baseline: { id: 1, name: "Ada" }, validationRules: null },
  ];

  const run = await runSuite(contracts, async () => ({
    status: 200,
    statusText: "OK",
    headers: {},
    contentType: "application/json",
    body: JSON.stringify({ id: 2, name: "Grace" }),
    size: 25,
    elapsed: 10,
  }));

  const missing = run.results.find((r) => r.contractId === noBaseId);
  const ok = run.results.find((r) => r.contractId === withBaseId);
  assert.equal(missing.hasBaseline, false);
  assert.equal(missing.structuralStatus, "skipped");
  assert.equal(missing.structuralSkipReason, "No approved baseline exists for this endpoint.");
  assert.equal(missing.status, "skipped");
  assert.equal(ok.hasBaseline, true);
  assert.equal(ok.structuralStatus, "passed");
  assert.equal(ok.status, "passed");
  assert.equal(run.overallStatus, "passed");
});

test("16. Old clients sending baseline in POST /api/contracts continue working unchanged", async () => {
  await withServer({}, async (base) => {
    const res = await fetch(`${base}/api/contracts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Classic Client",
        url: "https://api.example.com/classic",
        baseline: { ok: true },
        baselineStatus: 200,
      }),
    });
    assert.equal(res.status, 201);
    const { contract } = await res.json();
    assert.equal(contract.hasBaseline, true);
    assert.equal(contract.endpointId, contract.id);
    assert.deepEqual(contract.baseline, { ok: true });
    assert.equal(contract.method, "GET");
    assert.equal(contract.status, "active");
  });
});

test("buildContractsAuditReport reports duplicates, invalid URLs, missing/non-structured baselines, bad rules, and suite refs read-only", () => {
  const contracts = [
    { _id: "c1", name: "Users A", url: "https://api.example.com/users", baseline: { id: 1 }, validationRules: null },
    { _id: "c2", name: "Users B", url: "https://API.example.com/users#hash", baseline: null, validationRules: [{ path: "id" }] },
    { _id: "c3", name: "Bad URL", url: "not-a-url", baseline: "primitive", validationRules: null },
  ];
  const suites = [{ _id: "s1", name: "Smoke", contractIds: ["c1"] }];

  const report = buildContractsAuditReport({ contracts, suites });
  assert.equal(report.readOnly, true);
  assert.equal(report.totalContracts, 3);
  assert.equal(report.validUrlCount, 2);
  assert.equal(report.invalidUrlCount, 1);
  assert.equal(report.duplicateGroups.length, 1);
  assert.deepEqual(report.duplicateGroups[0].contracts.map((c) => c.id), ["c1", "c2"]);
  assert.equal(report.referencedBySuites.length, 1);
  assert.equal(report.referencedBySuites[0].id, "c1");
  assert.equal(report.unreferencedContracts.length, 2);
  assert.deepEqual(report.missingBaselines.map((c) => c.id), ["c2"]);
  assert.deepEqual(report.nonStructuredBaselines.map((c) => c.id), ["c3"]);
  assert.deepEqual(report.invalidValidationRules.map((c) => c.id), ["c2"]);
});

test("Stage 0C.2: archive lifecycle persists, blocks new suite additions, preserves existing suite refs/history, and skips HTTP calls", async () => {
  const activeId = makeObjectId();
  const archivedId = makeObjectId();
  const suiteId = makeObjectId();
  const historicalRunId = makeObjectId();
  const requestedUrls = [];

  const contracts = [
    {
      _id: activeId,
      name: "Active Orders",
      url: "https://api.example.com/orders",
      status: "active",
      baseline: { id: 1, total: 10 },
      baselineStatus: 200,
      validationRules: null,
    },
    {
      _id: archivedId,
      name: "Legacy Orders",
      url: "https://api.example.com/legacy-orders",
      status: "active",
      baseline: { id: 9 },
      baselineStatus: 200,
      validationRules: [{ path: "id", type: "number", required: true }],
    },
  ];
  const suites = [
    { _id: suiteId, name: "Orders Suite", description: "", contractIds: [activeId, archivedId] },
  ];
  const historicalRuns = [
    {
      _id: historicalRunId,
      suiteId,
      suiteName: "Orders Suite",
      status: "passed",
      durationMs: 25,
      summary: { total: 2, passed: 2, failed: 0, warning: 0, skipped: 0 },
      results: [
        { contractId: archivedId, contractName: "Legacy Orders", status: "passed", responseTimeMs: 15, httpStatus: 200 },
      ],
      createdAt: new Date("2026-12-01T00:00:00.000Z"),
    },
  ];

  await withServer(
    {
      contracts,
      suites,
      runs: historicalRuns,
      performLiveRequest: async (url) => {
        requestedUrls.push(url);
        return {
          status: 200,
          statusText: "OK",
          headers: {},
          contentType: "application/json",
          body: JSON.stringify({ id: 2, total: 25 }),
          size: 20,
          elapsed: 11,
        };
      },
    },
    async (base, contractStore, { suiteStore, runStore }) => {
      // 1. Archive endpoint persists status without destroying baseline/rules
      const archiveRes = await fetch(`${base}/api/contracts/${archivedId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "archived" }),
      });
      assert.equal(archiveRes.status, 200);
      const archivedContract = (await archiveRes.json()).contract;
      assert.equal(archivedContract.status, "archived");
      assert.deepEqual(archivedContract.baseline, { id: 9 });
      assert.equal(archivedContract.validationRules.length, 1);

      // 2. Archived endpoints remain retrievable via GET /api/contracts and status filter
      const allData = await (await fetch(`${base}/api/contracts`)).json();
      assert.equal(allData.contracts.length, 2);
      assert.equal(allData.total, 2);
      const archivedOnly = await (await fetch(`${base}/api/contracts?status=archived`)).json();
      assert.deepEqual(archivedOnly.contracts.map((c) => c.id), [archivedId]);
      const activeOnly = await (await fetch(`${base}/api/contracts?status=active`)).json();
      assert.deepEqual(activeOnly.contracts.map((c) => c.id), [activeId]);
      const invalidFilter = await fetch(`${base}/api/contracts?status=deleted`);
      assert.equal(invalidFilter.status, 400);

      // 3. Archived endpoints cannot be added to a newly created suite
      const createSuiteRes = await fetch(`${base}/api/suites`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Blocked Suite", contractIds: [archivedId] }),
      });
      assert.equal(createSuiteRes.status, 400);
      assert.match((await createSuiteRes.json()).error, /archived/i);

      // 4. Existing suite can be edited while retaining its already-referenced archived endpoint
      const editRetainRes = await fetch(`${base}/api/suites/${suiteId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Orders Suite Updated", contractIds: [activeId, archivedId] }),
      });
      assert.equal(editRetainRes.status, 200);
      assert.deepEqual((await editRetainRes.json()).suite.contractIds, [activeId, archivedId]);

      // 5. Adding a newly archived endpoint to a suite that didn't already have it is rejected
      const otherSuiteId = makeObjectId();
      suiteStore.push({ _id: otherSuiteId, name: "Other Suite", description: "", contractIds: [activeId] });
      const editAddArchivedRes = await fetch(`${base}/api/suites/${otherSuiteId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contractIds: [activeId, archivedId] }),
      });
      assert.equal(editAddArchivedRes.status, 400);
      assert.match((await editAddArchivedRes.json()).error, /archived/i);

      // 6. Running the existing suite skips archived endpoint without calling performLiveRequest, while executing active endpoint
      const runRes = await fetch(`${base}/api/suites/${suiteId}/run`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      assert.equal(runRes.status, 200);
      const runData = await runRes.json();
      assert.deepEqual(requestedUrls, ["https://api.example.com/orders"]);
      const archivedResult = runData.run.results.find((r) => r.contractId === archivedId);
      const activeResult = runData.run.results.find((r) => r.contractId === activeId);
      assert.equal(archivedResult.status, "skipped");
      assert.equal(archivedResult.endpointStatus, "archived");
      assert.equal(archivedResult.skipReason, "Endpoint is archived.");
      assert.equal(archivedResult.requestStatus, "skipped");
      assert.equal(archivedResult.structuralStatus, "skipped");
      assert.equal(archivedResult.validationStatus, "skipped");
      assert.equal(activeResult.status, "passed");
      assert.equal(runData.run.status, "passed");

      // 7. Historical SuiteRun remains completely intact
      const preservedRun = runStore.find((r) => String(r._id) === historicalRunId);
      assert.ok(preservedRun);
      assert.equal(preservedRun.results[0].contractId, archivedId);
      assert.equal(preservedRun.results[0].responseTimeMs, 15);

      // 8. Restoring the archived endpoint returns it to active status with baseline intact
      const restoreRes = await fetch(`${base}/api/contracts/${archivedId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "active" }),
      });
      assert.equal(restoreRes.status, 200);
      assert.equal((await restoreRes.json()).contract.status, "active");
      assert.deepEqual(contractStore.find((c) => String(c._id) === archivedId).baseline, { id: 9 });
    },
  );
});

test("Stage 0C.2: GET /api/contracts returns more than 50 endpoints without silent truncation", async () => {
  const many = Array.from({ length: 65 }, (_, i) => ({
    _id: makeObjectId(),
    name: `Endpoint ${i + 1}`,
    url: `https://api.example.com/items/${i + 1}`,
    status: "active",
    baseline: null,
    baselineStatus: null,
    validationRules: null,
  }));

  await withServer({ contracts: many }, async (base) => {
    const res = await fetch(`${base}/api/contracts`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.equal(data.contracts.length, 65);
    assert.equal(data.total, 65);
    assert.equal(data.contracts[0].endpointId, data.contracts[0].id);
  });
});
