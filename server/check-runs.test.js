import assert from "node:assert/strict";
import test from "node:test";
import mongoose from "mongoose";
import { CheckRun } from "./db.js";
import { persistSuiteCheckRuns, sanitizeValidationRulesSnapshot } from "./check-run-service.js";
import { createApp } from "./server.js";

function cloneDoc(value) {
  if (value === null || typeof value !== "object") return value;
  if (value instanceof mongoose.Types.ObjectId) return new mongoose.Types.ObjectId(value);
  if (value instanceof Date) return new Date(value.getTime());
  if (Array.isArray(value)) return value.map(cloneDoc);
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    out[k] = cloneDoc(v);
  }
  return out;
}

function makeObjectId() {
  return new mongoose.Types.ObjectId();
}

function castError() {
  const err = new Error("Cast to ObjectId failed");
  err.name = "CastError";
  return err;
}

function matchesFilter(doc, filter = {}) {
  return Object.entries(filter).every(([key, value]) => {
    if (value && typeof value === "object" && Array.isArray(value.$in)) {
      return value.$in.some((item) => String(item) === String(doc[key]));
    }
    return String(doc[key]) === String(value);
  });
}

function makeQuery(result) {
  let rows = result;
  const query = {
    sort(spec = {}) {
      if (Array.isArray(rows) && spec.executedAt === -1) {
        rows = [...rows].sort((a, b) => new Date(b.executedAt).getTime() - new Date(a.executedAt).getTime());
      }
      if (Array.isArray(rows) && spec.createdAt === -1) {
        rows = [...rows].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      }
      return query;
    },
    skip(count) {
      if (Array.isArray(rows)) rows = rows.slice(count);
      return query;
    },
    limit(count) {
      if (Array.isArray(rows)) rows = rows.slice(0, count);
      return query;
    },
    lean() {
      return Promise.resolve(rows === null ? null : cloneDoc(rows));
    },
    then(resolve, reject) {
      return Promise.resolve(rows).then(resolve, reject);
    },
  };
  return query;
}

function makeComparisonModel(initial = []) {
  const store = [...initial];
  return {
    store,
    async create(doc) {
      const created = { _id: makeObjectId(), ...cloneDoc(doc), timestamp: new Date() };
      store.push(created);
      return created;
    },
    find(filter = {}) {
      return makeQuery(store.filter((d) => matchesFilter(d, filter)));
    },
    async deleteMany() {
      const deletedCount = store.length;
      store.length = 0;
      return { deletedCount };
    },
  };
}

function makeContractModel(initial = []) {
  const store = initial.map((c) => ({
    ...cloneDoc(c),
    _id: c._id || makeObjectId(),
    status: c.status || "active",
    method: c.method || "GET",
  }));
  return {
    store,
    find(filter = {}) {
      return makeQuery(store.filter((d) => matchesFilter(d, filter)));
    },
    findById(id) {
      if (!mongoose.isValidObjectId(id)) {
        return { lean: () => Promise.reject(castError()), then: (_, rj) => Promise.reject(castError()).then(undefined, rj) };
      }
      const found = store.find((d) => String(d._id) === String(id)) || null;
      return makeQuery(found);
    },
    async findByIdAndUpdate(id, update) {
      const found = store.find((d) => String(d._id) === String(id));
      if (!found) return null;
      Object.assign(found, cloneDoc(update));
      return makeQuery(found);
    },
  };
}

function makeSuiteModel(initial = []) {
  const store = initial.map((s) => ({ ...cloneDoc(s), _id: s._id || makeObjectId() }));
  return {
    store,
    findById(id) {
      const found = store.find((d) => String(d._id) === String(id)) || null;
      return makeQuery(found);
    },
  };
}

function makeSuiteRunModel(initial = []) {
  const store = initial.map((r) => ({ ...cloneDoc(r), _id: r._id || makeObjectId() }));
  return {
    store,
    async create(doc) {
      const created = { _id: makeObjectId(), ...cloneDoc(doc), createdAt: new Date() };
      store.push(created);
      return created;
    },
    findById(id) {
      if (!mongoose.isValidObjectId(id)) {
        return { lean: () => Promise.reject(castError()), then: (_, rj) => Promise.reject(castError()).then(undefined, rj) };
      }
      const found = store.find((d) => String(d._id) === String(id)) || null;
      return makeQuery(found);
    },
  };
}

function makeCheckRunModel(initial = [], { failNextCreate = 0, failAlways = false } = {}) {
  const store = initial.map((d) => ({ ...cloneDoc(d), _id: d._id || makeObjectId() }));
  const state = { failRemaining: failNextCreate, failAlways };
  return {
    store,
    state,
    async create(doc) {
      if (state.failAlways || state.failRemaining > 0) {
        if (state.failRemaining > 0) state.failRemaining -= 1;
        throw new Error("Simulated CheckRun write failure");
      }
      if (
        doc.source === "test-suite" &&
        typeof doc.suiteRunId === "string" &&
        store.some(
          (item) =>
            item.source === "test-suite" &&
            item.suiteRunId === doc.suiteRunId &&
            String(item.endpointId) === String(doc.endpointId),
        )
      ) {
        const dup = new Error("E11000 duplicate key error");
        dup.code = 11000;
        throw dup;
      }
      const created = {
        _id: makeObjectId(),
        ...cloneDoc(doc),
        endpointId: String(doc.endpointId),
        createdAt: new Date(),
      };
      store.push(created);
      return created;
    },
    find(filter = {}) {
      return makeQuery(store.filter((d) => matchesFilter(d, filter)));
    },
    findOne(filter = {}) {
      if (filter._id && !mongoose.isValidObjectId(filter._id)) {
        return { lean: () => Promise.reject(castError()), then: (_, rj) => Promise.reject(castError()).then(undefined, rj) };
      }
      const found = store.find((d) => matchesFilter(d, filter)) || null;
      return makeQuery(found);
    },
    async countDocuments(filter = {}) {
      return store.filter((d) => matchesFilter(d, filter)).length;
    },
  };
}

async function withServer({ contracts = [], suites = [], runs = [], checkRuns = [], checkRunOptions = {}, performLiveRequest, dbUp = true } = {}, fn) {
  const model = makeComparisonModel();
  const contractModel = makeContractModel(contracts);
  const suiteModel = makeSuiteModel(suites);
  const suiteRunModel = makeSuiteRunModel(runs);
  const checkRunModel = makeCheckRunModel(checkRuns, checkRunOptions);
  let liveCalls = 0;
  const wrappedLiveRequest = async (url) => {
    liveCalls += 1;
    if (performLiveRequest) return performLiveRequest(url, liveCalls);
    return {
      status: 200,
      statusText: "OK",
      headers: { "set-cookie": "session=secret-cookie", authorization: "Bearer super-secret-jwt" },
      contentType: "application/json",
      body: JSON.stringify({ id: 1, name: "Ada" }),
      size: 22,
      elapsed: 15,
    };
  };

  const app = createApp({
    model,
    contractModel,
    suiteModel,
    suiteRunModel,
    checkRunModel,
    databaseConnected: () => dbUp,
    performLiveRequest: wrappedLiveRequest,
  });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await fn({
      base,
      contractModel,
      suiteModel,
      suiteRunModel,
      checkRunModel,
      getLiveCalls: () => liveCalls,
    });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test("1 & 4. Live API structural CheckRun via POST /api/comparisons links active BaselineVersion", async () => {
  const endpointId = makeObjectId();
  const versionId = makeObjectId();
  await withServer({
    contracts: [{
      _id: endpointId,
      name: "Users API",
      url: "https://api.example.com/users?token=topsecret123&page=1",
      baseline: { id: 1, name: "Ada" },
      activeBaselineVersionId: versionId,
      activeBaselineVersion: 2,
    }],
  }, async ({ base, checkRunModel }) => {
    const res = await fetch(`${base}/api/comparisons`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        endpointId: String(endpointId),
        name: "Live API: Users API",
        source: "Live API comparison",
        baseline: { fake: true },
        latest: { id: 2, name: "Grace" },
        requestUrl: "https://api.example.com/users?token=topsecret123&page=1",
        httpStatus: 200,
        contentType: "application/json; charset=utf-8",
        responseTimeMs: 42,
        responseSizeBytes: 28,
        bodyKind: "structured-json",
        responseId: "resp-101",
      }),
    });
    assert.equal(res.status, 201);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.equal(checkRunModel.store.length, 1);
    assert.equal(data.checkRun.endpointId, String(endpointId));
    assert.equal(data.checkRun.source, "live-api");
    assert.equal(data.checkRun.operation, "live-structural");
    assert.equal(data.checkRun.baselineReferenceType, "versioned");
    assert.equal(data.checkRun.baselineVersion, 2);
    assert.equal(data.checkRun.baselineVersionId, String(versionId));
    assert.equal(data.checkRun.structuralStatus, "passed");
    assert.equal(data.checkRun.validationStatus, "not-run");
    assert.equal(data.checkRun.outcome, "passed");
    assert.equal(data.checkRun.requestUrl.includes("topsecret123"), false);
    assert.equal(data.checkRun.requestUrl.includes("REDACTED"), true);
    assert.equal(data.checkRun.responseCorrelationId, "resp-101");
  });
});

test("2. Live API validation CheckRun via POST /api/contracts/:id/validate", async () => {
  const endpointId = makeObjectId();
  await withServer({
    contracts: [{
      _id: endpointId,
      name: "Profile API",
      url: "https://api.example.com/profile",
      validationRules: [{ path: "id", type: "number", required: true }],
    }],
  }, async ({ base, checkRunModel }) => {
    const res = await fetch(`${base}/api/contracts/${endpointId}/validate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        response: { id: 7 },
        requestUrl: "https://api.example.com/profile",
        httpStatus: 200,
        contentType: "application/json",
        responseTimeMs: 18,
        responseSizeBytes: 8,
        bodyKind: "structured-json",
      }),
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.status, "passed");
    assert.equal(checkRunModel.store.length, 1);
    assert.equal(data.checkRun.operation, "live-validation");
    assert.equal(data.checkRun.structuralStatus, "not-run");
    assert.equal(data.checkRun.baselineReferenceType, "none");
    assert.equal(data.checkRun.validationStatus, "passed");
    assert.equal(data.checkRun.outcome, "passed");
  });
});

test("3. Diff Studio POST /api/comparisons without endpointId creates NO CheckRun", async () => {
  await withServer({}, async ({ base, checkRunModel }) => {
    const res = await fetch(`${base}/api/comparisons`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Diff Studio",
        source: "Manual paste",
        baseline: { a: 1 },
        latest: { a: 2, b: true },
      }),
    });
    assert.equal(res.status, 201);
    const data = await res.json();
    assert.equal(data.checkRun, undefined);
    assert.equal(checkRunModel.store.length, 0);
  });
});

test("5 & 6. Legacy unversioned baseline vs missing baseline references", async () => {
  const legacyId = makeObjectId();
  const noneId = makeObjectId();
  await withServer({
    contracts: [
      { _id: legacyId, name: "Legacy", url: "https://api.example.com/legacy", baseline: { ok: true } },
      { _id: noneId, name: "NoBaseline", url: "https://api.example.com/none", baseline: null },
    ],
  }, async ({ base }) => {
    const r1 = await fetch(`${base}/api/comparisons`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        endpointId: String(legacyId),
        baseline: { ok: true },
        latest: { ok: true },
        httpStatus: 200,
      }),
    });
    const d1 = await r1.json();
    assert.equal(d1.checkRun.baselineReferenceType, "legacy");
    assert.equal(d1.checkRun.baselineVersionId, null);
    assert.equal(d1.checkRun.structuralStatus, "passed");

    const r2 = await fetch(`${base}/api/comparisons`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        endpointId: String(noneId),
        baseline: { ok: true },
        latest: { ok: true },
        httpStatus: 200,
      }),
    });
    const d2 = await r2.json();
    assert.equal(d2.checkRun.baselineReferenceType, "none");
    assert.equal(d2.checkRun.structuralStatus, "skipped");
    assert.equal(d2.checkRun.outcome, "skipped");
  });
});

test("7, 8, 9, 10, 11. Validation rules snapshot, skipped, failed, warning, and non-2xx outcomes", async () => {
  const endpointId = makeObjectId();
  await withServer({
    contracts: [{ _id: endpointId, name: "Orders", url: "https://api.example.com/orders", validationRules: [] }],
  }, async ({ base }) => {
    // No rules -> skipped (never passed)
    const rSkip = await fetch(`${base}/api/contracts/${endpointId}/validate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ response: { id: 1 }, httpStatus: 200 }),
    });
    const dSkip = await rSkip.json();
    assert.equal(dSkip.checkRun.validationStatus, "skipped");
    assert.equal(dSkip.checkRun.validationConfigured, false);
    assert.equal(dSkip.checkRun.outcome, "skipped");

    // Failed validation
    const failRules = [{ path: "id", type: "number", required: true }];
    const rFail = await fetch(`${base}/api/contracts/${endpointId}/validate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ response: { id: "wrong" }, rules: failRules, httpStatus: 200 }),
    });
    const dFail = await rFail.json();
    assert.equal(dFail.checkRun.validationStatus, "failed");
    assert.equal(dFail.checkRun.outcome, "failed");
    assert.equal(dFail.checkRun.validationRulesSnapshot[0].path, "id");

    // Warning validation (additional field with warn policy)
    const warnRules = [{ path: "", type: "object", additionalFields: "warn" }];
    const rWarn = await fetch(`${base}/api/contracts/${endpointId}/validate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ response: { extra: 1 }, rules: warnRules, httpStatus: 200 }),
    });
    const dWarn = await rWarn.json();
    assert.equal(dWarn.checkRun.validationStatus, "warning");
    assert.equal(dWarn.checkRun.outcome, "warning");

    // Non-2xx HTTP status preserved and fails overall outcome
    const r500 = await fetch(`${base}/api/contracts/${endpointId}/validate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        response: { id: 5 },
        rules: [{ path: "id", type: "number", required: true }],
        httpStatus: 500,
      }),
    });
    const d500 = await r500.json();
    assert.equal(d500.checkRun.httpStatus, 500);
    assert.equal(d500.checkRun.validationStatus, "passed");
    assert.equal(d500.checkRun.outcome, "failed");
  });
});

test("12, 13, 14. SuiteRun creates one CheckRun per endpoint, skips archived and missing baselines", async () => {
  const activeId = makeObjectId();
  const noBaseId = makeObjectId();
  const archivedId = makeObjectId();
  const suiteId = makeObjectId();
  await withServer({
    contracts: [
      {
        _id: activeId,
        name: "Active",
        url: "https://api.example.com/active",
        baseline: { id: 1, name: "Ada" },
        activeBaselineVersionId: makeObjectId(),
        activeBaselineVersion: 1,
        validationRules: [{ path: "id", type: "number", required: true }],
      },
      {
        _id: noBaseId,
        name: "NoBase",
        url: "https://api.example.com/nobase",
        baseline: null,
        validationRules: [],
      },
      {
        _id: archivedId,
        name: "Archived",
        url: "https://api.example.com/archived",
        status: "archived",
        baseline: { id: 1 },
      },
    ],
    suites: [{ _id: suiteId, name: "Core Suite", contractIds: [String(activeId), String(noBaseId), String(archivedId)] }],
  }, async ({ base, checkRunModel, getLiveCalls }) => {
    const res = await fetch(`${base}/api/suites/${suiteId}/run`, { method: "POST" });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.checkRuns.createdCount, 3);
    assert.equal(getLiveCalls(), 2); // archived endpoint never fetched

    const byEp = new Map(checkRunModel.store.map((cr) => [cr.endpointId, cr]));
    assert.equal(byEp.get(String(activeId)).outcome, "passed");
    assert.equal(byEp.get(String(activeId)).baselineVersion, 1);
    assert.equal(byEp.get(String(noBaseId)).structuralStatus, "skipped");
    assert.equal(byEp.get(String(noBaseId)).validationStatus, "skipped");
    assert.equal(byEp.get(String(archivedId)).outcome, "skipped");
    assert.equal(byEp.get(String(archivedId)).reason, "Endpoint is archived.");

    const suiteRunsRes = await fetch(`${base}/api/suite-runs/${data.run.id}/check-runs`);
    const suiteRunsData = await suiteRunsRes.json();
    assert.equal(suiteRunsData.total, 3);
  });
});

test("15 & 16. CheckRun snapshot survives later baseline and validation rule mutations", async () => {
  const endpointId = makeObjectId();
  const v1 = makeObjectId();
  await withServer({
    contracts: [{
      _id: endpointId,
      name: "Products",
      url: "https://api.example.com/products",
      baseline: { id: 1 },
      activeBaselineVersionId: v1,
      activeBaselineVersion: 1,
      validationRules: [{ path: "id", type: "number", required: true }],
    }],
  }, async ({ base, contractModel }) => {
    const r = await fetch(`${base}/api/contracts/${endpointId}/validate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ response: { id: 10 }, httpStatus: 200 }),
    });
    const { checkRun } = await r.json();

    // Mutate endpoint baseline and rules afterwards
    contractModel.store[0].baseline = null;
    contractModel.store[0].activeBaselineVersionId = null;
    contractModel.store[0].activeBaselineVersion = null;
    contractModel.store[0].validationRules = [{ path: "title", type: "string", required: true }];

    const fetched = await fetch(`${base}/api/check-runs/${checkRun.id}`).then((x) => x.json());
    assert.equal(fetched.checkRun.validationRulesSnapshot[0].path, "id");
    assert.equal(fetched.checkRun.validationStatus, "passed");
  });
});

test("17 & 18. Cross-endpoint isolation, pagination, and source/outcome filtering", async () => {
  const epA = makeObjectId();
  const epB = makeObjectId();
  const cr1 = makeObjectId();
  const cr2 = makeObjectId();
  const cr3 = makeObjectId();
  await withServer({
    contracts: [
      { _id: epA, name: "A", url: "https://api.example.com/a" },
      { _id: epB, name: "B", url: "https://api.example.com/b" },
    ],
    checkRuns: [
      { _id: cr1, endpointId: String(epA), source: "live-api", operation: "live-structural", executedAt: "2026-01-01T10:00:00Z", requestUrl: "https://api.example.com/a", outcome: "passed" },
      { _id: cr2, endpointId: String(epA), source: "test-suite", operation: "suite-endpoint", executedAt: "2026-01-02T10:00:00Z", requestUrl: "https://api.example.com/a", outcome: "failed" },
      { _id: cr3, endpointId: String(epB), source: "live-api", operation: "live-validation", executedAt: "2026-01-03T10:00:00Z", requestUrl: "https://api.example.com/b", outcome: "warning" },
    ],
  }, async ({ base }) => {
    const cross = await fetch(`${base}/api/contracts/${epB}/check-runs/${cr1}`);
    assert.equal(cross.status, 404);
    const crossDirect = await fetch(`${base}/api/check-runs/${cr1}?endpointId=${epB}`);
    assert.equal(crossDirect.status, 404);

    const paged = await fetch(`${base}/api/check-runs?limit=2&page=1`).then((r) => r.json());
    assert.equal(paged.total, 3);
    assert.equal(paged.totalPages, 2);
    assert.equal(paged.checkRuns[0].id, String(cr3));

    const filtered = await fetch(`${base}/api/contracts/${epA}/check-runs?source=test-suite&outcome=failed`).then((r) => r.json());
    assert.equal(filtered.total, 1);
    assert.equal(filtered.checkRuns[0].id, String(cr2));

    const badFilter = await fetch(`${base}/api/check-runs?source=invalid`);
    assert.equal(badFilter.status, 400);
    const badLimit = await fetch(`${base}/api/check-runs?limit=999`);
    assert.equal(badLimit.status, 400);
  });
});

test("19. Sensitive credentials, headers, bodies, and rule values are never stored", async () => {
  const endpointId = makeObjectId();
  const suiteId = makeObjectId();
  await withServer({
    contracts: [{
      _id: endpointId,
      name: "Auth",
      url: "https://user:pass@api.example.com/auth?api_key=sk_live_secret9999",
      baseline: { id: 1, token: "eyJhbGciOiJIUzI1NiJ9.abcdef123456.sig" },
      validationRules: [{ path: "auth.token", type: "string", allowedValues: ["secret-value"] }],
    }],
    suites: [{ _id: suiteId, name: "Auth Suite", contractIds: [String(endpointId)] }],
  }, async ({ base, checkRunModel }) => {
    await fetch(`${base}/api/suites/${suiteId}/run`, { method: "POST" });
    const stored = checkRunModel.store[0];
    const serialized = JSON.stringify(stored);
    assert.equal(serialized.includes("secret-cookie"), false);
    assert.equal(serialized.includes("super-secret-jwt"), false);
    assert.equal(serialized.includes("sk_live_secret9999"), false);
    assert.equal(serialized.includes("user:pass"), false);
    assert.equal(serialized.includes("secret-value"), false);
    assert.equal(stored.validationRulesRedacted, true);
    assert.deepEqual(stored.validationRulesSnapshot[0].allowedValues, ["[REDACTED]"]);
    assert.equal("headers" in stored, false);
    assert.equal("rawBody" in stored, false);
  });

  const redacted = sanitizeValidationRulesSnapshot([
    { path: "status", type: "string", allowedValues: ["Bearer abcdefgh12345678"] },
  ]);
  assert.equal(redacted.redacted, true);
  assert.deepEqual(redacted.rules[0].allowedValues, ["[REDACTED]"]);
});

test("20. Large structural changes and validation issues are bounded with truncated flag", async () => {
  const endpointId = makeObjectId();
  const hugeBaseline = {};
  const hugeLatest = {};
  const hugeRules = [];
  for (let i = 0; i < 120; i += 1) {
    hugeBaseline[`old_${i}`] = i;
    hugeLatest[`new_${i}`] = "wrong";
    hugeRules.push({ path: `req_${i}`, type: "string", required: true });
  }
  await withServer({
    contracts: [{ _id: endpointId, name: "Huge", url: "https://api.example.com/huge", baseline: hugeBaseline }],
  }, async ({ base }) => {
    const rStruct = await fetch(`${base}/api/comparisons`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        endpointId: String(endpointId),
        baseline: hugeBaseline,
        latest: hugeLatest,
        httpStatus: 200,
      }),
    }).then((r) => r.json());
    assert.equal(rStruct.checkRun.truncated, true);
    assert.equal(rStruct.checkRun.structuralChanges.changes.length, 100);
    assert.equal(rStruct.checkRun.structuralChanges.omittedCount, 140);

    const rVal = await fetch(`${base}/api/contracts/${endpointId}/validate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ response: {}, rules: hugeRules, httpStatus: 200 }),
    }).then((r) => r.json());
    assert.equal(rVal.checkRun.truncated, true);
    assert.equal(rVal.checkRun.validationIssues.length, 100);
  });
});

test("21 & 23. Persistence failure preserves SuiteRun and idempotent retry recovers without HTTP re-fetch", async () => {
  const endpointId = makeObjectId();
  const suiteId = makeObjectId();
  await withServer({
    contracts: [{
      _id: endpointId,
      name: "Billing",
      url: "https://api.example.com/billing",
      baseline: { id: 1, name: "Ada" },
      activeBaselineVersionId: makeObjectId(),
      activeBaselineVersion: 4,
    }],
    suites: [{ _id: suiteId, name: "Billing Suite", contractIds: [String(endpointId)] }],
    checkRunOptions: { failNextCreate: 1 },
  }, async ({ base, checkRunModel, getLiveCalls }) => {
    const runRes = await fetch(`${base}/api/suites/${suiteId}/run`, { method: "POST" }).then((r) => r.json());
    assert.equal(runRes.success, true);
    assert.equal(runRes.checkRuns.errorCount, 1);
    assert.equal(runRes.checkRuns.retryAvailable, true);
    assert.equal(getLiveCalls(), 1);
    assert.equal(checkRunModel.store.length, 0);

    // First retry recovers from stored SuiteRun snapshot without re-fetching HTTP
    const retry1 = await fetch(`${base}/api/suite-runs/${runRes.run.id}/check-runs/retry`, { method: "POST" }).then((r) => r.json());
    assert.equal(retry1.checkRuns.createdCount, 1);
    assert.equal(retry1.checkRuns.existingCount, 0);
    assert.equal(getLiveCalls(), 1);
    assert.equal(checkRunModel.store.length, 1);

    // Second retry hits unique-key idempotency (11000) and creates zero duplicates
    const retry2 = await fetch(`${base}/api/suite-runs/${runRes.run.id}/check-runs/retry`, { method: "POST" }).then((r) => r.json());
    assert.equal(retry2.checkRuns.createdCount, 0);
    assert.equal(retry2.checkRuns.existingCount, 1);
    assert.equal(checkRunModel.store.length, 1);
  });

  // Also test direct persistSuiteCheckRuns idempotency
  const directModel = makeCheckRunModel();
  const ep = String(makeObjectId());
  const first = await persistSuiteCheckRuns({
    checkRunModel: directModel,
    suiteId: "s1",
    suiteRunId: "sr-1",
    results: [{ contractId: ep, contractName: "E", url: "https://api.example.com/e", hasBaseline: false, hasValidationRules: false }],
  });
  const second = await persistSuiteCheckRuns({
    checkRunModel: directModel,
    suiteId: "s1",
    suiteRunId: "sr-1",
    results: [{ contractId: ep, contractName: "E", url: "https://api.example.com/e", hasBaseline: false, hasValidationRules: false }],
  });
  assert.equal(first.createdCount, 1);
  assert.equal(second.existingCount, 1);
  assert.equal(directModel.store.length, 1);
});

test("22. CheckRun schema defines required descending and unique partial indexes", () => {
  const indexes = CheckRun.schema.indexes();
  assert.ok(
    indexes.some(([fields]) => fields.endpointId === 1 && fields.executedAt === -1),
    "Expected { endpointId: 1, executedAt: -1 } index",
  );
  assert.ok(
    indexes.some(([fields]) => fields.executedAt === -1 && Object.keys(fields).length === 1),
    "Expected { executedAt: -1 } index",
  );
  const partialUnique = indexes.find(
    ([fields, opts]) => fields.suiteRunId === 1 && fields.endpointId === 1 && opts?.unique === true,
  );
  assert.ok(partialUnique, "Expected unique { suiteRunId: 1, endpointId: 1 } partial index");
  assert.equal(partialUnique[1].partialFilterExpression.source, "test-suite");
});

test("24. local-* IDs rejected with HTTP 400 and no mutation routes exist for CheckRuns", async () => {
  const crId = makeObjectId();
  await withServer({}, async ({ base }) => {
    const rComp = await fetch(`${base}/api/comparisons`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ endpointId: "local-abc", baseline: {}, latest: {} }),
    });
    assert.equal(rComp.status, 400);

    const rVal = await fetch(`${base}/api/contracts/local-abc/validate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ response: {} }),
    });
    assert.equal(rVal.status, 400);

    const rList = await fetch(`${base}/api/contracts/local-abc/check-runs`);
    assert.equal(rList.status, 400);

    const rFilter = await fetch(`${base}/api/check-runs?endpointId=local-abc`);
    assert.equal(rFilter.status, 400);

    const rPut = await fetch(`${base}/api/check-runs/${crId}`, { method: "PUT" });
    const rPatch = await fetch(`${base}/api/check-runs/${crId}`, { method: "PATCH" });
    const rDel = await fetch(`${base}/api/check-runs/${crId}`, { method: "DELETE" });
    assert.equal(rPut.status, 404);
    assert.equal(rPatch.status, 404);
    assert.equal(rDel.status, 404);
  });
});
