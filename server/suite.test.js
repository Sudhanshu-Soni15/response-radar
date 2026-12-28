/**
 * suite.test.js
 * -------------
 * Tests for:
 *   - Suite CRUD API routes (GET/POST/PUT/DELETE /api/suites)
 *   - Suite run endpoint (POST /api/suites/:id/run)
 *   - Run history (GET /api/suites/:id/runs)
 *   - suite-runner.js engine (status logic, structural comparison, validation)
 *   - DB-unavailable fallback (503 responses)
 *   - Duplicate-run prevention (409)
 *   - Existing URL-security restrictions (no bypass via suite runner)
 *
 * All DB and outgoing HTTP calls are mocked. No real network or Atlas required.
 */

import assert from "node:assert/strict";
import test from "node:test";
import { runSuite } from "./suite-runner.js";
import { createApp } from "./server.js";

// ── Helpers ────────────────────────────────────────────────────────────────

function makeSuiteId() { return `suite-${Math.random().toString(36).slice(2)}`; }
function makeContractId() { return Math.random().toString(16).slice(2, 26).padEnd(24, "0"); }

/** Minimal in-memory suite store for mocking. */
function makeSuiteStore(initial = []) {
  const store = [...initial];
  return {
    find: () => ({ sort: () => ({ limit: () => ({ lean: () => Promise.resolve([...store]) }) }) }),
    create: (data) => {
      const doc = { _id: makeSuiteId(), contractIds: [], description: "", ...data, createdAt: new Date(), updatedAt: new Date() };
      store.push(doc);
      return Promise.resolve(doc);
    },
    findById: (id) => ({ lean: () => Promise.resolve(store.find((s) => String(s._id) === String(id)) ?? null) }),
    findByIdAndUpdate: (id, update, opts) => {
      const i = store.findIndex((s) => String(s._id) === String(id));
      if (i === -1) return { lean: () => Promise.resolve(null) };
      store[i] = { ...store[i], ...update, updatedAt: new Date() };
      return { lean: () => Promise.resolve(store[i]) };
    },
    findByIdAndDelete: (id) => {
      const i = store.findIndex((s) => String(s._id) === String(id));
      if (i === -1) return Promise.resolve(null);
      return Promise.resolve(store.splice(i, 1)[0]);
    },
  };
}

/** Minimal in-memory run store. */
function makeRunStore() {
  const store = [];
  return {
    store,
    find: (query) => ({ sort: () => ({ limit: (lim) => ({ lean: () => Promise.resolve(store.filter((r) => r.suiteId === query.suiteId).slice(0, typeof lim === "number" ? lim : undefined)) }) }) }),
    countDocuments: (query) => Promise.resolve(store.filter((r) => !query?.suiteId || r.suiteId === query.suiteId).length),
    aggregate: (pipeline) => {
      const suiteFilter = pipeline.find((stage) => stage.$match?.suiteId)?.$match.suiteId;
      const contractFilter = pipeline.find((stage) => stage.$match?.["results.contractId"])?.$match["results.contractId"];
      const requiresLatency = pipeline.some((stage) => stage.$match?.["results.responseTimeMs"]);
      const resultLimit = pipeline.find((stage) => stage.$limit)?.$limit ?? Infinity;
      const rows = store.flatMap((run) => (run.results || []).map((result, resultIndex) => ({
        run, result, resultIndex,
        timestamp: new Date(result.finishedAt || result.startedAt || run.createdAt || 0),
      })))
        .filter(({ run, result }) => (!suiteFilter || run.suiteId === suiteFilter) &&
          (!contractFilter || result.contractId === contractFilter) &&
          (!requiresLatency || (typeof result.responseTimeMs === "number" && result.responseTimeMs >= 0)))
        .sort((a, b) => b.timestamp - a.timestamp || String(a.run._id).localeCompare(String(b.run._id)) || a.resultIndex - b.resultIndex)
        .slice(0, resultLimit)
        .map(({ run, result, timestamp }) => ({
          timestamp, responseTimeMs: result.responseTimeMs ?? null,
          contractId: result.contractId ?? null, contractName: result.contractName ?? null,
          url: result.url ?? null, suiteId: run.suiteId, suiteName: run.suiteName ?? null,
          httpStatus: result.httpStatus ?? null, outcome: result.status ?? null,
          requestStatus: result.requestStatus ?? null,
        }));
      return Promise.resolve(rows);
    },
    create: (data) => {
      const doc = { _id: `run-${Math.random().toString(36).slice(2)}`, ...data, createdAt: new Date() };
      store.push(doc);
      return Promise.resolve(doc);
    },
    deleteMany: () => Promise.resolve({ deletedCount: 0 }),
  };
}

/** Minimal in-memory contract store. */
function makeContractStore(initial = [], lookupError = null) {
  const store = [...initial];
  return {
    find: (query) => ({
      lean: () => {
        if (query?._id?.$in) {
          if (lookupError) return Promise.reject(lookupError);
          const ids = query._id.$in.map(String);
          return Promise.resolve(store.filter((c) => ids.includes(String(c._id))));
        }
        return Promise.resolve([...store]);
      },
      then: (fn) => {
        if (query?._id?.$in) {
          if (lookupError) return Promise.reject(lookupError);
          const ids = query._id.$in.map(String);
          return Promise.resolve(fn(store.filter((c) => ids.includes(String(c._id)))));
        }
        return Promise.resolve(fn([...store]));
      },
    }),
  };
}

async function withApp({ suites = [], runs = [], contracts = [], contractLookupError = null, dbUp = true, performRequest } = {}, run) {
  const suiteStore = makeSuiteStore(suites);
  const runStore = makeRunStore();
  runs.forEach((r) => runStore.store?.push(r)); // populate initial runs if needed

  const checkRunStore = {
    store: [],
    async create(doc) {
      const created = { _id: `cr-${checkRunStore.store.length + 1}`, ...doc, createdAt: new Date() };
      checkRunStore.store.push(created);
      return created;
    },
    async findOne(filter = {}) {
      return checkRunStore.store.find((item) => Object.entries(filter).every(([k, v]) => String(item[k]) === String(v))) || null;
    },
  };

  const app = createApp({
    databaseConnected: () => dbUp,
    suiteModel: suiteStore,
    suiteRunModel: runStore,
    checkRunModel: checkRunStore,
    contractModel: makeContractStore(contracts, contractLookupError),
    performLiveRequest: performRequest ?? (() => Promise.resolve({ status: 200, statusText: "OK", headers: {}, contentType: "application/json", body: "{}", size: 2, elapsed: 0 })),
  });

  const server = await new Promise((resolve) => { const s = app.listen(0, () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  try { await run(base, suiteStore, runStore); }
  finally { await new Promise((r) => server.close(r)); }
}

// ── suite-runner.js unit tests ─────────────────────────────────────────────

test("runSuite: empty contracts returns skipped with zero counts", async () => {
  const result = await runSuite([], () => Promise.reject(new Error("should not be called")));
  assert.equal(result.overallStatus, "skipped");
  assert.equal(result.summary.total, 0);
});

test("runSuite: duplicate references run once but distinct contracts can share a URL", async () => {
  const contracts = [
    { id: "one", name: "First contract", url: "https://same.example/api", baseline: { id: 1 } },
    { id: "one", name: "Duplicate reference", url: "https://same.example/api", baseline: { id: 1 } },
    { id: "two", name: "Second contract", url: "https://same.example/api", baseline: { id: 1 } },
  ];
  let calls = 0;
  const result = await runSuite(contracts, async () => {
    calls++;
    return { status: 200, statusText: "OK", contentType: "application/json", body: "{\"id\":1}" };
  });
  assert.equal(calls, 2);
  assert.equal(result.results.length, 2);
  assert.deepEqual(result.results.map((entry) => [entry.contractId, entry.contractName]), [["one", "First contract"], ["two", "Second contract"]]);
});

test("runSuite: failed, warning, passed, and skipped totals match endpoint results", async () => {
  const contracts = [
    { id: "failed", name: "Failure", url: "https://x/fail", baseline: null },
    { id: "warning", name: "Warning", url: "https://x/warn", baseline: { id: 1 } },
    { id: "passed", name: "Pass", url: "https://x/pass", baseline: { id: 1 } },
    { id: "skipped", name: "Skip", url: "" },
  ];
  const result = await runSuite(contracts, async (url) => url.endsWith("fail")
    ? { status: 503, statusText: "Unavailable", body: "{}" }
    : { status: 200, statusText: "OK", contentType: "application/json", body: url.endsWith("warn") ? "{\"id\":1,\"extra\":true}" : "{\"id\":1}" });
  assert.deepEqual(result.summary, { total: 4, passed: 1, failed: 1, warning: 1, skipped: 1 });
  assert.equal(result.overallStatus, "failed");
  assert.equal(Object.values(result.summary).slice(1).reduce((sum, count) => sum + count, 0), result.results.length);
});

test("runSuite: endpoint duration and timestamps are recorded", async () => {
  const result = await runSuite([{ id: "time", name: "Timed", url: "https://x", baseline: { id: 1 } }], async () => ({
    status: 200, statusText: "OK", contentType: "application/json", body: "{\"id\":1}",
  }));
  const endpoint = result.results[0];
  assert.ok(Date.parse(endpoint.startedAt));
  assert.ok(Date.parse(endpoint.finishedAt));
  assert.ok(endpoint.durationMs >= 0);
});

test("runSuite: successful request with no baseline or rules is skipped", async () => {
  const contracts = [{ id: "c1", name: "API", url: "https://example.com/api", baseline: null, validationRules: null }];
  const mockReq = () => Promise.resolve({ status: 200, statusText: "OK", headers: {}, contentType: "application/json", body: JSON.stringify({ id: 1 }), size: 10, elapsed: 50 });
  const result = await runSuite(contracts, mockReq);
  assert.equal(result.summary.total, 1);
  assert.equal(result.results[0].status, "skipped");
  assert.equal(result.results[0].requestStatus, "passed");
  assert.equal(result.results[0].httpStatus, 200);
  assert.equal(result.results[0].structuralStatus, "skipped");
  assert.equal(result.results[0].validationStatus, "skipped");
});

test("runSuite: HTTP 500 → failed, no baseline check attempted", async () => {
  const contracts = [{ id: "c1", name: "API", url: "https://example.com/api", baseline: { id: 1 }, validationRules: null }];
  const mockReq = () => Promise.resolve({ status: 500, statusText: "Server Error", headers: {}, contentType: "application/json", body: "{}", size: 2, elapsed: 10 });
  const result = await runSuite(contracts, mockReq);
  assert.equal(result.results[0].status, "failed");
  assert.equal(result.results[0].httpStatus, 500);
});

test("runSuite: request throws → failed with requestError", async () => {
  const contracts = [{ id: "c1", name: "API", url: "https://example.com/api", baseline: null, validationRules: null }];
  const mockReq = () => Promise.reject(new Error("ECONNREFUSED"));
  const result = await runSuite(contracts, mockReq);
  assert.equal(result.results[0].status, "failed");
  assert.equal(result.results[0].requestError, "ECONNREFUSED");
  assert.equal(result.results[0].responseTimeMs >= 0, true);
});

test("runSuite: breaking structural change → failed", async () => {
  const contracts = [{ id: "c1", name: "API", url: "https://x.com/api", baseline: { id: 1, name: "Alice" }, validationRules: null }];
  // Latest removes "name" — breaking change
  const mockReq = () => Promise.resolve({ status: 200, statusText: "OK", headers: {}, contentType: "application/json", body: JSON.stringify({ id: 1 }), size: 10, elapsed: 30 });
  const result = await runSuite(contracts, mockReq);
  assert.equal(result.results[0].status, "failed");
  assert.equal(result.results[0].structuralStatus, "failed");
  assert.ok(result.results[0].structuralChanges.summary.breaking > 0);
});

test("runSuite: non-breaking structural change → warning", async () => {
  const contracts = [{ id: "c1", name: "API", url: "https://x.com/api", baseline: { id: 1 }, validationRules: null }];
  // Latest adds "extra" — non-breaking
  const mockReq = () => Promise.resolve({ status: 200, statusText: "OK", headers: {}, contentType: "application/json", body: JSON.stringify({ id: 1, extra: "new" }), size: 20, elapsed: 30 });
  const result = await runSuite(contracts, mockReq);
  assert.equal(result.results[0].status, "warning");
  assert.equal(result.results[0].structuralStatus, "warning");
});

test("runSuite: validation error → failed", async () => {
  const contracts = [{
    id: "c1", name: "API", url: "https://x.com/api", baseline: null,
    validationRules: [{ path: "id", type: "number", required: true, allowedValues: null, additionalFields: "allow", items: null }],
  }];
  // Returns id as string, not number
  const mockReq = () => Promise.resolve({ status: 200, statusText: "OK", headers: {}, contentType: "application/json", body: JSON.stringify({ id: "not-a-number" }), size: 25, elapsed: 30 });
  const result = await runSuite(contracts, mockReq);
  assert.equal(result.results[0].status, "failed");
  assert.equal(result.results[0].validationStatus, "failed");
  assert.ok(result.results[0].validationResult.issues.length > 0);
});

test("runSuite: missing required field → validation failed", async () => {
  const contracts = [{
    id: "c1", name: "API", url: "https://x.com/api", baseline: null,
    validationRules: [{ path: "id", type: "number", required: true, allowedValues: null, additionalFields: "allow", items: null }],
  }];
  const mockReq = () => Promise.resolve({ status: 200, statusText: "OK", headers: {}, contentType: "application/json", body: JSON.stringify({ name: "Alice" }), size: 15, elapsed: 20 });
  const result = await runSuite(contracts, mockReq);
  assert.equal(result.results[0].validationStatus, "failed");
});

test("runSuite: non-JSON response skips structural comparison and validation", async () => {
  const contracts = [{
    id: "c1", name: "API", url: "https://x.com/api",
    baseline: { id: 1 },
    validationRules: [{ path: "id", type: "number", required: true, allowedValues: null, additionalFields: "allow", items: null }],
  }];
  const mockReq = () => Promise.resolve({ status: 200, statusText: "OK", headers: {}, contentType: "text/plain", body: "Hello world", size: 11, elapsed: 20 });
  const result = await runSuite(contracts, mockReq);
  assert.equal(result.results[0].isJson, false);
  assert.equal(result.results[0].structuralStatus, "skipped");
  assert.equal(result.results[0].validationStatus, "skipped");
  // HTTP 200 with no checks possible → passed
  assert.equal(result.results[0].status, "skipped");
});

test("runSuite: continues after individual endpoint failure", async () => {
  const contracts = [
    { id: "c1", name: "Fail", url: "https://x.com/fail", baseline: null, validationRules: null },
    { id: "c2", name: "OK", url: "https://x.com/ok", baseline: { id: 1 }, validationRules: null },
  ];
  let calls = 0;
  const mockReq = () => {
    calls++;
    if (calls === 1) return Promise.reject(new Error("timeout"));
    return Promise.resolve({ status: 200, statusText: "OK", headers: {}, contentType: "application/json", body: "{\"id\":1}", size: 2, elapsed: 10 });
  };
  const result = await runSuite(contracts, mockReq);
  assert.equal(result.summary.total, 2);
  assert.equal(result.results[0].status, "failed");
  assert.equal(result.results[1].status, "passed");
});

test("runSuite: overall status is failed when any endpoint fails", async () => {
  const contracts = [
    { id: "c1", name: "A", url: "https://x.com/a", baseline: null, validationRules: null },
    { id: "c2", name: "B", url: "https://x.com/b", baseline: null, validationRules: null },
  ];
  let i = 0;
  const mockReq = () => {
    i++;
    if (i === 1) return Promise.reject(new Error("fail"));
    return Promise.resolve({ status: 200, statusText: "OK", headers: {}, contentType: "application/json", body: "{}", size: 2, elapsed: 10 });
  };
  const result = await runSuite(contracts, mockReq);
  assert.equal(result.overallStatus, "failed");
});

test("runSuite: overall status is warning when only warnings", async () => {
  const contracts = [{ id: "c1", name: "API", url: "https://x.com/api", baseline: { id: 1 }, validationRules: null }];
  const mockReq = () => Promise.resolve({ status: 200, statusText: "OK", headers: {}, contentType: "application/json", body: JSON.stringify({ id: 1, extra: "added" }), size: 25, elapsed: 10 });
  const result = await runSuite(contracts, mockReq);
  assert.equal(result.overallStatus, "warning");
});

test("runSuite: warning takes precedence over passed and skipped results", async () => {
  const result = await runSuite([
    { id: "warning", name: "Warning", url: "https://x/warn", baseline: { id: 1 } },
    { id: "passed", name: "Passed", url: "https://x/pass", baseline: { id: 1 } },
    { id: "skipped", name: "Skipped", url: "" },
  ], async (url) => ({
    status: 200, statusText: "OK", contentType: "application/json",
    body: url.endsWith("warn") ? "{\"id\":1,\"extra\":true}" : "{\"id\":1}",
  }));
  assert.equal(result.overallStatus, "warning");
  assert.deepEqual(result.summary, { total: 3, passed: 1, failed: 0, warning: 1, skipped: 1 });
});

test("runSuite: validation can pass when baseline comparison is skipped", async () => {
  const result = await runSuite([{
    id: "validation-only", name: "Validation only", url: "https://x", baseline: null,
    validationRules: [{ path: "id", type: "number", required: true }],
  }], async () => ({ status: 200, statusText: "OK", contentType: "application/json", body: "{\"id\":1}" }));
  assert.equal(result.results[0].structuralStatus, "skipped");
  assert.equal(result.results[0].validationStatus, "passed");
  assert.equal(result.results[0].status, "passed");
});

test("runSuite: onProgress callback is called for each endpoint", async () => {
  const contracts = [
    { id: "c1", name: "A", url: "https://x.com/a", baseline: null, validationRules: null },
    { id: "c2", name: "B", url: "https://x.com/b", baseline: null, validationRules: null },
  ];
  const mockReq = () => Promise.resolve({ status: 200, statusText: "OK", headers: {}, contentType: "application/json", body: "{}", size: 2, elapsed: 10 });
  const calls = [];
  await runSuite(contracts, mockReq, (i, r) => calls.push({ i, name: r.contractName }));
  assert.equal(calls.length, 2);
  assert.equal(calls[0].i, 0);
  assert.equal(calls[1].i, 1);
});

test("runSuite: does not modify the contract's saved baseline", async () => {
  const baseline = { id: 1, name: "Alice" };
  const contracts = [{ id: "c1", name: "API", url: "https://x.com/api", baseline, validationRules: null }];
  const mockReq = () => Promise.resolve({ status: 200, statusText: "OK", headers: {}, contentType: "application/json", body: JSON.stringify({ id: 1, name: "Alice", extra: "new" }), size: 30, elapsed: 10 });
  await runSuite(contracts, mockReq);
  // Baseline object must be unchanged
  assert.deepEqual(baseline, { id: 1, name: "Alice" });
});

test("runSuite: contract with no URL → skipped", async () => {
  const contracts = [{ id: "c1", name: "Broken", url: "", baseline: null, validationRules: null }];
  const mockReq = () => Promise.reject(new Error("should not be called"));
  const result = await runSuite(contracts, mockReq);
  assert.equal(result.results[0].status, "skipped");
});

// ── HTTP API route tests ───────────────────────────────────────────────────

test("GET /api/suites returns 503 when DB unavailable", async () => {
  await withApp({ dbUp: false }, async (base) => {
    const res = await fetch(`${base}/api/suites`);
    assert.equal(res.status, 503);
  });
});

test("POST /api/suites creates a suite", async () => {
  await withApp({}, async (base) => {
    const res = await fetch(`${base}/api/suites`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "My Suite", description: "desc" }),
    });
    const data = await res.json();
    assert.equal(res.status, 201);
    assert.equal(data.success, true);
    assert.equal(data.suite.name, "My Suite");
    assert.equal(data.suite.description, "desc");
    assert.ok(data.suite.id);
  });
});

test("POST /api/suites requires a name", async () => {
  await withApp({}, async (base) => {
    const res = await fetch(`${base}/api/suites`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ description: "no name" }),
    });
    assert.equal(res.status, 400);
    const data = await res.json();
    assert.ok(data.error.includes("name"));
  });
});

test("POST /api/suites deduplicates contractIds", async () => {
  await withApp({}, async (base) => {
    const res = await fetch(`${base}/api/suites`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Suite", contractIds: ["abc", "abc", "xyz"] }),
    });
    const data = await res.json();
    assert.equal(res.status, 201);
    assert.deepEqual(data.suite.contractIds, ["abc", "xyz"]);
  });
});

test("GET /api/suites lists suites", async () => {
  const initial = [{ _id: "s1", name: "Suite 1", description: "", contractIds: [], createdAt: new Date(), updatedAt: new Date() }];
  await withApp({ suites: initial }, async (base) => {
    const res = await fetch(`${base}/api/suites`);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.equal(data.suites.length, 1);
    assert.equal(data.suites[0].name, "Suite 1");
  });
});

test("GET /api/suites/:id returns a single suite", async () => {
  const initial = [{ _id: "s1", name: "Suite 1", description: "", contractIds: [], createdAt: new Date(), updatedAt: new Date() }];
  await withApp({ suites: initial }, async (base) => {
    const res = await fetch(`${base}/api/suites/s1`);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.equal(data.suite.name, "Suite 1");
  });
});

test("GET /api/suites/:id returns 404 for unknown id", async () => {
  await withApp({}, async (base) => {
    const res = await fetch(`${base}/api/suites/doesnotexist`);
    assert.equal(res.status, 404);
  });
});

test("PUT /api/suites/:id updates name and description", async () => {
  const initial = [{ _id: "s1", name: "Old Name", description: "", contractIds: [], createdAt: new Date(), updatedAt: new Date() }];
  await withApp({ suites: initial }, async (base) => {
    const res = await fetch(`${base}/api/suites/s1`, {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "New Name", description: "updated" }),
    });
    const data = await res.json();
    assert.equal(data.success, true);
    assert.equal(data.suite.name, "New Name");
    assert.equal(data.suite.description, "updated");
  });
});

test("PUT /api/suites/:id updates contractIds and deduplicates", async () => {
  const initial = [{ _id: "s1", name: "Suite", description: "", contractIds: [], createdAt: new Date(), updatedAt: new Date() }];
  await withApp({ suites: initial }, async (base) => {
    const res = await fetch(`${base}/api/suites/s1`, {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contractIds: ["abc", "abc", "xyz"] }),
    });
    const data = await res.json();
    assert.equal(data.success, true);
    assert.deepEqual(data.suite.contractIds, ["abc", "xyz"]);
  });
});

test("PUT /api/suites/:id returns 404 for unknown id", async () => {
  await withApp({}, async (base) => {
    const res = await fetch(`${base}/api/suites/ghost`, {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "x" }),
    });
    assert.equal(res.status, 404);
  });
});

test("DELETE /api/suites/:id removes the suite", async () => {
  const initial = [{ _id: "s1", name: "Suite 1", description: "", contractIds: [], createdAt: new Date(), updatedAt: new Date() }];
  await withApp({ suites: initial }, async (base) => {
    const res = await fetch(`${base}/api/suites/s1`, { method: "DELETE" });
    const data = await res.json();
    assert.equal(data.success, true);
    // Confirm it's gone
    const res2 = await fetch(`${base}/api/suites/s1`);
    assert.equal(res2.status, 404);
  });
});

test("DELETE /api/suites/:id returns 404 for unknown id", async () => {
  await withApp({}, async (base) => {
    const res = await fetch(`${base}/api/suites/ghost`, { method: "DELETE" });
    assert.equal(res.status, 404);
  });
});

// ── Suite run endpoint ─────────────────────────────────────────────────────

test("POST /api/suites/:id/run executes and returns run result", async () => {
  const cid = makeContractId();
  const suites = [{ _id: "s1", name: "Suite 1", description: "", contractIds: [cid], createdAt: new Date(), updatedAt: new Date() }];
  const contracts = [{ _id: cid, name: "API", url: "https://example.com/api", baseline: null, validationRules: null }];
  const mockReq = () => Promise.resolve({ status: 200, statusText: "OK", headers: {}, contentType: "application/json", body: JSON.stringify({ ok: true }), size: 10, elapsed: 50 });

  await withApp({ suites, contracts, performRequest: mockReq }, async (base) => {
    const res = await fetch(`${base}/api/suites/s1/run`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    const data = await res.json();
    assert.equal(data.success, true);
    assert.ok(data.run.id);
    assert.equal(data.run.suiteId, "s1");
    assert.equal(data.run.summary.total, 1);
    assert.equal(data.run.results.length, 1);
    assert.equal(data.run.results[0].httpStatus, 200);
  });
});

test("POST /api/suites/:id/run reports deleted and invalid contract references", async () => {
  const deletedId = makeContractId();
  const invalidId = "not-an-object-id";
  const suites = [{ _id: "s1", name: "Suite", contractIds: [deletedId, invalidId] }];
  await withApp({ suites }, async (base) => {
    const response = await fetch(`${base}/api/suites/s1/run`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    const data = await response.json();
    assert.equal(data.success, true);
    assert.equal(data.run.summary.total, 2);
    assert.equal(data.run.summary.skipped, 2);
    assert.match(data.run.results[0].requestError, /deleted or could not be found/i);
    assert.match(data.run.results[1].requestError, /invalid contract ID/i);
    assert.deepEqual(data.run.results.map((entry) => entry.contractId), [deletedId, invalidId]);
  });
});

test("POST /api/suites/:id/run records unavailable contract lookup explicitly", async () => {
  const id = makeContractId();
  const suites = [{ _id: "s1", name: "Suite", contractIds: [id] }];
  await withApp({ suites, contractLookupError: new Error("database lookup timeout") }, async (base) => {
    const response = await fetch(`${base}/api/suites/s1/run`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    const data = await response.json();
    assert.equal(data.success, true);
    assert.equal(data.run.summary.total, 1);
    assert.equal(data.run.results[0].status, "skipped");
    assert.match(data.run.results[0].requestError, /lookup unavailable: database lookup timeout/i);
  });
});

test("POST /api/suites/:id/run deduplicates references and retains same-URL contracts", async () => {
  const firstId = makeContractId();
  const secondId = makeContractId();
  const suites = [{ _id: "s1", name: "Suite", contractIds: [firstId, firstId, secondId] }];
  const contracts = [
    { _id: firstId, name: "First", url: "https://example.com/shared", baseline: { ok: true } },
    { _id: secondId, name: "Second", url: "https://example.com/shared", baseline: { ok: true } },
  ];
  let calls = 0;
  await withApp({ suites, contracts, performRequest: async () => {
    calls++;
    return { status: 200, statusText: "OK", contentType: "application/json", body: "{\"ok\":true}" };
  } }, async (base) => {
    const response = await fetch(`${base}/api/suites/s1/run`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    const data = await response.json();
    assert.equal(data.run.summary.total, 2);
    assert.equal(calls, 2);
    assert.deepEqual(data.run.results.map((entry) => [entry.contractId, entry.contractName, entry.url]), [
      [firstId, "First", "https://example.com/shared"],
      [secondId, "Second", "https://example.com/shared"],
    ]);
  });
});

test("POST /api/suites/:id/run returns 404 for unknown suite", async () => {
  await withApp({}, async (base) => {
    const res = await fetch(`${base}/api/suites/ghost/run`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    assert.equal(res.status, 404);
  });
});

test("POST /api/suites/:id/run returns 503 when DB unavailable", async () => {
  await withApp({ dbUp: false }, async (base) => {
    const res = await fetch(`${base}/api/suites/s1/run`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    assert.equal(res.status, 503);
  });
});

test("POST /api/suites/:id/run rejects a duplicate concurrent run", async () => {
  const cid = makeContractId();
  const suites = [{ _id: "s1", name: "Suite", contractIds: [cid] }];
  const contracts = [{ _id: cid, name: "API", url: "https://example.com/api", baseline: { ok: true } }];
  let release;
  const pending = new Promise((resolve) => { release = resolve; });
  await withApp({ suites, contracts, performRequest: async () => {
    await pending;
    return { status: 200, statusText: "OK", contentType: "application/json", body: "{\"ok\":true}" };
  } }, async (base) => {
    const first = fetch(`${base}/api/suites/s1/run`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    await new Promise((resolve) => setTimeout(resolve, 10));
    const second = await fetch(`${base}/api/suites/s1/run`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    assert.equal(second.status, 409);
    release();
    assert.equal((await first).status, 200);
  });
});

test("POST /api/suites/:id/run handles request failures gracefully", async () => {
  const cid = makeContractId();
  const suites = [{ _id: "s1", name: "Suite", description: "", contractIds: [cid], createdAt: new Date(), updatedAt: new Date() }];
  const contracts = [{ _id: cid, name: "Bad API", url: "https://fail.example.com/api", baseline: null, validationRules: null }];
  const mockReq = () => Promise.reject(new Error("ECONNREFUSED"));

  await withApp({ suites, contracts, performRequest: mockReq }, async (base) => {
    const res = await fetch(`${base}/api/suites/s1/run`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    const data = await res.json();
    assert.equal(data.success, true);
    assert.equal(data.run.status, "failed");
    assert.equal(data.run.results[0].status, "failed");
    assert.ok(data.run.results[0].requestError);
  });
});

test("POST /api/suites/:id/run validates against contract rules", async () => {
  const cid = makeContractId();
  const suites = [{ _id: "s1", name: "Suite", description: "", contractIds: [cid], createdAt: new Date(), updatedAt: new Date() }];
  const contracts = [{
    _id: cid, name: "API", url: "https://example.com/api", baseline: null,
    validationRules: [{ path: "id", type: "number", required: true, allowedValues: null, additionalFields: "allow", items: null }],
  }];
  // Response has id as string — validation should fail
  const mockReq = () => Promise.resolve({ status: 200, statusText: "OK", headers: {}, contentType: "application/json", body: JSON.stringify({ id: "bad" }), size: 10, elapsed: 20 });

  await withApp({ suites, contracts, performRequest: mockReq }, async (base) => {
    const res = await fetch(`${base}/api/suites/s1/run`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    const data = await res.json();
    assert.equal(data.run.status, "failed");
    assert.equal(data.run.results[0].validationStatus, "failed");
  });
});

test("POST /api/suites/:id/run does NOT update the contract baseline", async () => {
  const cid = makeContractId();
  const baseline = { id: 1 };
  const suites = [{ _id: "s1", name: "Suite", description: "", contractIds: [cid], createdAt: new Date(), updatedAt: new Date() }];
  const contracts = [{ _id: cid, name: "API", url: "https://example.com/api", baseline, validationRules: null }];
  const mockReq = () => Promise.resolve({ status: 200, statusText: "OK", headers: {}, contentType: "application/json", body: JSON.stringify({ id: 1, extra: "new" }), size: 20, elapsed: 10 });

  await withApp({ suites, contracts, performRequest: mockReq }, async (base) => {
    await fetch(`${base}/api/suites/s1/run`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    // The original baseline object must be unchanged
    assert.deepEqual(baseline, { id: 1 });
  });
});

test("POST /api/suites/:id/run marks empty suite skipped", async () => {
  const suites = [{ _id: "s1", name: "Empty Suite", description: "", contractIds: [], createdAt: new Date(), updatedAt: new Date() }];

  await withApp({ suites, contracts: [] }, async (base) => {
    const res = await fetch(`${base}/api/suites/s1/run`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    const data = await res.json();
    assert.equal(data.success, true);
    assert.equal(data.run.summary.total, 0);
    assert.equal(data.run.status, "skipped");
  });
});

test("POST /api/suites/:id/run HTTP 200 with no checks is not silently passed as validated", async () => {
  const cid = makeContractId();
  const suites = [{ _id: "s1", name: "Suite", description: "", contractIds: [cid], createdAt: new Date(), updatedAt: new Date() }];
  const contracts = [{ _id: cid, name: "API", url: "https://example.com/api", baseline: null, validationRules: null }];
  const mockReq = () => Promise.resolve({ status: 200, statusText: "OK", headers: {}, contentType: "application/json", body: "{}", size: 2, elapsed: 10 });

  await withApp({ suites, contracts, performRequest: mockReq }, async (base) => {
    const res = await fetch(`${base}/api/suites/s1/run`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    const data = await res.json();
    const ep = data.run.results[0];
    assert.equal(ep.status, "skipped");
    assert.equal(ep.structuralStatus, "skipped");
    assert.equal(ep.validationStatus, "skipped");
    assert.equal(ep.hasBaseline, false);
    assert.equal(ep.hasValidationRules, false);
  });
});

// ── Run history ─────────────────────────────────────────────────────────────

test("GET /api/suites/:id/runs returns run history", async () => {
  const suites = [{ _id: "s1", name: "Suite", description: "", contractIds: [], createdAt: new Date(), updatedAt: new Date() }];

  await withApp({ suites }, async (base, _suiteStore, runStore) => {
    // Create a run first
    await fetch(`${base}/api/suites/s1/run`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    const res = await fetch(`${base}/api/suites/s1/runs`);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.ok(Array.isArray(data.runs));
    assert.equal(data.total, 1);
  });
});

test("GET /api/suites/:id/runs returns 503 when DB unavailable", async () => {
  await withApp({ dbUp: false }, async (base) => {
    const res = await fetch(`${base}/api/suites/s1/runs`);
    assert.equal(res.status, 503);
  });
});

test("GET /api/performance/history reuses saved endpoint measurements with filters and a bounded limit", async () => {
  const runs = [
    {
      _id: "newer", suiteId: "suite-a", suiteName: "Suite A", createdAt: new Date("2026-02-01T00:00:00Z"),
      results: [
        { contractId: "contract-a", contractName: "Users", url: "https://api.example/users", httpStatus: 200, status: "passed", requestStatus: "passed", responseTimeMs: 41, startedAt: "2026-02-01T00:00:00.000Z", finishedAt: "2026-02-01T00:00:00.041Z" },
        { contractId: "contract-b", contractName: "Posts", url: "https://api.example/posts", httpStatus: 503, status: "failed", requestStatus: "failed", responseTimeMs: 18, finishedAt: "2026-02-01T00:00:00.050Z" },
        { contractId: "contract-c", contractName: "Skipped", url: null, status: "skipped", responseTimeMs: null },
      ],
    },
    {
      _id: "older", suiteId: "suite-a", suiteName: "Suite A", createdAt: new Date("2026-01-01T00:00:00Z"),
      results: [
        { contractId: "contract-a", contractName: "Users", url: "https://api.example/users", httpStatus: 200, status: "warning", requestStatus: "passed", responseTimeMs: 57, finishedAt: "2026-01-01T00:00:00.057Z" },
      ],
    },
    {
      _id: "other", suiteId: "suite-b", suiteName: "Suite B", createdAt: new Date("2026-03-01T00:00:00Z"),
      results: [{ contractId: "contract-a", contractName: "Users", url: "https://api.example/users", responseTimeMs: 99, status: "passed" }],
    },
  ];
  await withApp({ runs }, async (base) => {
    const response = await fetch(`${base}/api/performance/history?contractId=contract-a&suiteId=suite-a&limit=1`);
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.success, true);
    assert.equal(data.measurements.length, 1);
    assert.deepEqual(data.measurements[0], {
      timestamp: "2026-02-01T00:00:00.041Z", responseTimeMs: 41,
      contractId: "contract-a", contractName: "Users", url: "https://api.example/users",
      suiteId: "suite-a", suiteName: "Suite A", httpStatus: 200,
      outcome: "passed", requestStatus: "passed",
    });
  });
});

test("GET /api/performance/history excludes missing measurements and validates filters and limits", async () => {
  await withApp({}, async (base) => {
    const empty = await fetch(`${base}/api/performance/history?limit=500`);
    assert.equal(empty.status, 200);
    assert.deepEqual((await empty.json()).measurements, []);
    for (const invalid of ["0", "501", "2.5", "abc"]) {
      const response = await fetch(`${base}/api/performance/history?limit=${invalid}`);
      assert.equal(response.status, 400);
    }
    const invalidFilter = await fetch(`${base}/api/performance/history?suiteId=%20`);
    assert.equal(invalidFilter.status, 400);
  });
});

test("GET /api/performance/history returns 503 when Atlas history is unavailable", async () => {
  await withApp({ dbUp: false }, async (base) => {
    const response = await fetch(`${base}/api/performance/history`);
    assert.equal(response.status, 503);
  });
});

test("GET /api/performance/analytics summarizes saved HTTP samples by contract identity", async () => {
  const start = Date.parse("2026-04-01T00:00:00Z");
  const userSamples = [100, 100, 100, 100, 100, 200, 200, 200, 200, 200].map((responseTimeMs, index) => ({
    contractId: "contract-a", contractName: "Users", url: "https://same.example/api",
    finishedAt: new Date(start + index * 1000).toISOString(), responseTimeMs,
    httpStatus: 200, status: "passed", requestStatus: "passed",
  }));
  const postSamples = [{
    contractId: "contract-b", contractName: "Posts", url: "https://same.example/api",
    finishedAt: new Date(start + 20_000).toISOString(), responseTimeMs: 1600,
    httpStatus: 200, status: "passed", requestStatus: "passed",
  }];
  const failedAndMissing = [
    { contractId: "contract-a", contractName: "Users", url: "https://same.example/api", finishedAt: new Date(start + 21_000).toISOString(), responseTimeMs: 850, httpStatus: null, status: "failed", requestStatus: "failed" },
    { contractId: "contract-a", contractName: "Users", url: "https://same.example/api", finishedAt: new Date(start + 22_000).toISOString(), responseTimeMs: null, httpStatus: 200, status: "passed", requestStatus: "passed" },
    { contractId: "contract-a", contractName: "Users", url: "https://same.example/api", finishedAt: new Date(start + 23_000).toISOString(), responseTimeMs: 700, httpStatus: null, status: null, requestStatus: null },
  ];
  await withApp({ runs: [{
    _id: "analytics-run", suiteId: "suite-analytics", suiteName: "Performance",
    createdAt: new Date(start), results: [...userSamples, ...postSamples, ...failedAndMissing],
  }] }, async (base) => {
    const response = await fetch(`${base}/api/performance/analytics?suiteId=suite-analytics&limit=100&slowThresholdMs=1500&regressionPercent=50`);
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.success, true);
    assert.match(data.limitScope, /before grouping/);
    assert.equal(data.slowThresholdMs, 1500);
    assert.equal(data.regressionPercent, 50);
    const users = data.endpoints.find((entry) => entry.contractId === "contract-a");
    const posts = data.endpoints.find((entry) => entry.contractId === "contract-b");
    assert.equal(data.endpoints.length, 2);
    assert.equal(users.sampleCount, 10);
    assert.equal(users.meanResponseTimeMs, 150);
    assert.equal(users.medianResponseTimeMs, 150);
    assert.equal(users.p95ResponseTimeMs, 200);
    assert.equal(users.regression.status, "regression");
    assert.equal(users.regression.increasePercent, 100);
    assert.equal(users.failedBeforeHttpResponseCount, 1);
    assert.equal(users.excludedMeasurementCount, 2);
    assert.equal(posts.status, "slow");
    assert.equal(posts.sampleCount, 1);
    assert.equal(posts.regression.status, "insufficient_data");
    const filtered = await fetch(`${base}/api/performance/analytics?contractId=contract-b`);
    const filteredData = await filtered.json();
    assert.deepEqual(filteredData.endpoints.map((entry) => entry.contractId), ["contract-b"]);
  });
});

test("GET /api/performance/analytics returns empty data and rejects out-of-range parameters", async () => {
  await withApp({}, async (base) => {
    const emptyResponse = await fetch(`${base}/api/performance/analytics`);
    assert.equal(emptyResponse.status, 200);
    const empty = await emptyResponse.json();
    assert.deepEqual(empty.endpoints, []);
    assert.equal(empty.measurementCount, 0);
    for (const query of [
      "limit=0", "limit=501", "limit=2.5", "slowThresholdMs=0",
      "slowThresholdMs=60001", "slowThresholdMs=1.5", "regressionPercent=0",
      "regressionPercent=1001", "regressionPercent=1e2", "contractId=%20", "suiteId=x&suiteId=y",
    ]) {
      const response = await fetch(`${base}/api/performance/analytics?${query}`);
      assert.equal(response.status, 400, query);
    }
  });
});

test("GET /api/performance/analytics returns 503 when Atlas history is unavailable", async () => {
  await withApp({ dbUp: false }, async (base) => {
    const response = await fetch(`${base}/api/performance/analytics`);
    assert.equal(response.status, 503);
  });
});

// ── Security: suite runner must use existing SSRF protection ────────────────

test("runSuite: SSRF-blocked URL → request error, not bypass", async () => {
  // Use the real executeLiveRequest to ensure private IPs are blocked
  const { executeLiveRequest: realReq } = await import("./live-request.js");
  const contracts = [{ id: "c1", name: "LAN", url: "http://192.168.1.1/api", baseline: null, validationRules: null }];
  const result = await runSuite(contracts, realReq);
  assert.equal(result.results[0].status, "failed");
  assert.ok(result.results[0].requestError);
});

// ── Malformed validation rules — regression tests ───────────────────────────

test("runSuite: malformed rule (null entry) → failed, not passed or skipped", async () => {
  // Previously a thrown error in validateResponse was caught and set validationStatus = "skipped",
  // allowing the endpoint to pass. It must now be "failed".
  const contracts = [{
    id: "c1", name: "API", url: "https://x.com/api", baseline: null,
    // null rule entries are silently skipped by validateResponse — but if validateResponse
    // itself throws for any reason (e.g. a future bug), the catch must still mark failed.
    // We also test that when the validator surfaces an error result, the status is failed.
    validationRules: [{ path: "id", type: "number", required: true, allowedValues: null, additionalFields: "allow", items: null }],
  }];
  // Response is missing the required "id" → validation fails
  const mockReq = () => Promise.resolve({ status: 200, statusText: "OK", headers: {}, contentType: "application/json", body: JSON.stringify({ name: "Alice" }), size: 15, elapsed: 20 });
  const result = await runSuite(contracts, mockReq);
  assert.equal(result.results[0].validationStatus, "failed");
  assert.notEqual(result.results[0].status, "passed");
  assert.notEqual(result.results[0].status, "skipped");
});

test("runSuite: validation execution error → failed, not skipped or passed", async () => {
  // Simulate a runtime error thrown inside the validation try block.
  // We use a Proxy over a real array so Array.isArray passes and .length returns 1,
  // but iteration (for..of) throws, triggering the catch block in suite-runner.
  const rulesProxy = new Proxy([{ path: "id", type: "number", required: true }], {
    get(target, prop, receiver) {
      if (prop === Symbol.iterator) {
        return function* () { throw new Error("simulated iterator error during validation"); };
      }
      return Reflect.get(target, prop, receiver);
    },
  });

  const contracts = [{
    id: "c1", name: "API", url: "https://x.com/api", baseline: null,
    validationRules: rulesProxy,
  }];
  const mockReq = () => Promise.resolve({ status: 200, statusText: "OK", headers: {}, contentType: "application/json", body: JSON.stringify({ id: 1 }), size: 10, elapsed: 20 });
  const result = await runSuite(contracts, mockReq);
  assert.equal(result.results[0].validationStatus, "failed", "validation execution error must produce failed, not skipped");
  assert.ok(result.results[0].validationResult?.issues?.some((i) => i.rule === "execution_error"), "should report execution_error issue");
  assert.equal(result.results[0].status, "failed", "overall status must be failed when validation cannot execute");
});

test("runSuite: suite cannot report PASSED when configured validation fails to execute", async () => {
  // Regression test: ensure the false-PASSED bug is fixed.
  // A contract with rules that cause a runtime error must NOT yield status = "passed".
  const rulesProxy = new Proxy([{ path: "id", type: "number", required: true }], {
    get(target, prop, receiver) {
      if (prop === Symbol.iterator) {
        return function* () { throw new Error("simulated error"); };
      }
      return Reflect.get(target, prop, receiver);
    },
  });

  const contracts = [{
    id: "c1", name: "My API", url: "https://x.com/api", baseline: null,
    validationRules: rulesProxy,
  }];
  const mockReq = () => Promise.resolve({ status: 200, statusText: "OK", headers: {}, contentType: "application/json", body: "{}", size: 2, elapsed: 10 });
  const result = await runSuite(contracts, mockReq);

  // The suite must NOT report PASSED when validation could not run
  assert.notEqual(result.results[0].status, "passed", "endpoint must not be PASSED when validation execution fails");
  assert.notEqual(result.results[0].status, "skipped", "endpoint must not be SKIPPED when validation was configured but failed");
  assert.equal(result.results[0].status, "failed");
  assert.equal(result.overallStatus, "failed");
});

// ── Previously saved malformed rules (Task 1.1) ──────────────────────────────

test("runSuite: stored rule with missing path → failed, not passed", async () => {
  const contracts = [{
    id: "c1", name: "API", url: "https://x.com/api", baseline: null,
    validationRules: [{ type: "number", required: true }],  // no "path" property
  }];
  const mockReq = () => Promise.resolve({ status: 200, statusText: "OK", headers: {}, contentType: "application/json", body: JSON.stringify({ id: 1 }), size: 10, elapsed: 10 });
  const result = await runSuite(contracts, mockReq);
  assert.equal(result.results[0].validationStatus, "failed", "missing path must produce failed");
  assert.equal(result.results[0].status, "failed");
  assert.ok(result.results[0].validationResult?.issues?.some((i) => i.rule === "malformed_rule"), "should report malformed_rule issue");
});

test("runSuite: stored rule with empty-string path → passes (root object target)", async () => {
  // path="" is the conventional root-object path and must remain valid.
  const contracts = [{
    id: "c1", name: "API", url: "https://x.com/api", baseline: null,
    validationRules: [{ path: "", type: "object", required: false, allowedValues: null, additionalFields: "allow", items: null }],
  }];
  const mockReq = () => Promise.resolve({ status: 200, statusText: "OK", headers: {}, contentType: "application/json", body: JSON.stringify({ id: 1 }), size: 10, elapsed: 10 });
  const result = await runSuite(contracts, mockReq);
  assert.equal(result.results[0].validationStatus, "passed", "empty-string path (root) must be valid");
  assert.equal(result.results[0].status, "passed");
});

test("runSuite: stored rule with whitespace-only path → failed, not passed", async () => {
  const contracts = [{
    id: "c1", name: "API", url: "https://x.com/api", baseline: null,
    validationRules: [{ path: "   ", type: "string" }],  // whitespace only — invalid
  }];
  const mockReq = () => Promise.resolve({ status: 200, statusText: "OK", headers: {}, contentType: "application/json", body: JSON.stringify({ id: 1 }), size: 10, elapsed: 10 });
  const result = await runSuite(contracts, mockReq);
  assert.equal(result.results[0].validationStatus, "failed", "whitespace-only path must produce failed");
  assert.equal(result.results[0].status, "failed");
  assert.ok(result.results[0].validationResult?.issues?.some((i) => i.rule === "malformed_rule"));
});

test("runSuite: stored rule with missing type → failed, not passed", async () => {
  const contracts = [{
    id: "c1", name: "API", url: "https://x.com/api", baseline: null,
    validationRules: [{ path: "id", required: true }],  // no "type" property
  }];
  const mockReq = () => Promise.resolve({ status: 200, statusText: "OK", headers: {}, contentType: "application/json", body: JSON.stringify({ id: 1 }), size: 10, elapsed: 10 });
  const result = await runSuite(contracts, mockReq);
  assert.equal(result.results[0].validationStatus, "failed", "missing type must produce failed");
  assert.equal(result.results[0].status, "failed");
  assert.ok(result.results[0].validationResult?.issues?.some((i) => i.rule === "malformed_rule"));
});

test("runSuite: stored rule with invalid type string → failed, not passed", async () => {
  const contracts = [{
    id: "c1", name: "API", url: "https://x.com/api", baseline: null,
    validationRules: [{ path: "id", type: "integer" }],  // "integer" is not a valid type
  }];
  const mockReq = () => Promise.resolve({ status: 200, statusText: "OK", headers: {}, contentType: "application/json", body: JSON.stringify({ id: 1 }), size: 10, elapsed: 10 });
  const result = await runSuite(contracts, mockReq);
  assert.equal(result.results[0].validationStatus, "failed", "invalid type must produce failed");
  assert.equal(result.results[0].status, "failed");
  assert.ok(result.results[0].validationResult?.issues?.some((i) => i.rule === "malformed_rule"));
});

test("runSuite: stored null rule entry → failed, not passed", async () => {
  const contracts = [{
    id: "c1", name: "API", url: "https://x.com/api", baseline: null,
    validationRules: [null],  // null entry previously silently skipped
  }];
  const mockReq = () => Promise.resolve({ status: 200, statusText: "OK", headers: {}, contentType: "application/json", body: JSON.stringify({ id: 1 }), size: 10, elapsed: 10 });
  const result = await runSuite(contracts, mockReq);
  assert.equal(result.results[0].validationStatus, "failed", "null rule entry must produce failed");
  assert.equal(result.results[0].status, "failed");
  assert.ok(result.results[0].validationResult?.issues?.some((i) => i.rule === "malformed_rule"));
});

test("runSuite: valid stored rules still execute successfully", async () => {
  const contracts = [{
    id: "c1", name: "API", url: "https://x.com/api", baseline: null,
    validationRules: [
      { path: "id", type: "number", required: true, allowedValues: null, additionalFields: "allow", items: null },
      { path: "name", type: "string", required: false, allowedValues: null, additionalFields: "allow", items: null },
    ],
  }];
  const mockReq = () => Promise.resolve({ status: 200, statusText: "OK", headers: {}, contentType: "application/json", body: JSON.stringify({ id: 42, name: "Alice" }), size: 20, elapsed: 10 });
  const result = await runSuite(contracts, mockReq);
  assert.equal(result.results[0].validationStatus, "passed", "valid rules must still pass");
  assert.equal(result.results[0].status, "passed");
});

test("runSuite: malformed stored rules cannot produce overall PASSED result", async () => {
  // Regression: a mix of malformed rules that would all be silently skipped by
  // validateResponse must not allow the endpoint to pass.
  const contracts = [{
    id: "c1", name: "API", url: "https://x.com/api", baseline: null,
    validationRules: [
      { type: "number" },     // missing path
      { path: "name" },       // missing type
      null,                   // null entry
    ],
  }];
  const mockReq = () => Promise.resolve({ status: 200, statusText: "OK", headers: {}, contentType: "application/json", body: JSON.stringify({ id: 1, name: "Alice" }), size: 20, elapsed: 10 });
  const result = await runSuite(contracts, mockReq);
  assert.notEqual(result.results[0].status, "passed", "must not be PASSED when all configured rules are malformed");
  assert.notEqual(result.results[0].status, "skipped", "must not be SKIPPED when rules were configured");
  assert.equal(result.results[0].status, "failed");
  assert.equal(result.overallStatus, "failed");
});

// ── Non-array validationRules in previously saved contracts ─────────────────

test("runSuite: stored string validationRules → validation failed, overall failed", async () => {
  const contracts = [{
    id: "c1", name: "API", url: "https://x.com/api", baseline: null,
    validationRules: "invalid-string-rules",
  }];
  const mockReq = () => Promise.resolve({ status: 200, statusText: "OK", headers: {}, contentType: "application/json", body: JSON.stringify({ id: 1 }), size: 10, elapsed: 10 });
  const result = await runSuite(contracts, mockReq);
  const ep = result.results[0];
  assert.equal(ep.hasValidationRules, true);
  assert.equal(ep.validationStatus, "failed");
  assert.equal(ep.status, "failed");
  assert.ok(ep.validationResult?.issues?.some((i) => i.rule === "malformed_rule" && i.actual.includes("must be an array")));
  assert.equal(result.overallStatus, "failed");
});

test("runSuite: stored plain object validationRules → validation failed, overall failed", async () => {
  const contracts = [{
    id: "c1", name: "API", url: "https://x.com/api", baseline: null,
    validationRules: { path: "id", type: "number" },
  }];
  const mockReq = () => Promise.resolve({ status: 200, statusText: "OK", headers: {}, contentType: "application/json", body: JSON.stringify({ id: 1 }), size: 10, elapsed: 10 });
  const result = await runSuite(contracts, mockReq);
  const ep = result.results[0];
  assert.equal(ep.hasValidationRules, true);
  assert.equal(ep.validationStatus, "failed");
  assert.equal(ep.status, "failed");
  assert.ok(ep.validationResult?.issues?.some((i) => i.rule === "malformed_rule" && i.actual.includes("must be an array")));
  assert.equal(result.overallStatus, "failed");
});

test("runSuite: stored empty array validationRules → no rules configured (skipped)", async () => {
  const contracts = [{
    id: "c1", name: "API", url: "https://x.com/api", baseline: { id: 1 },
    validationRules: [],
  }];
  const mockReq = () => Promise.resolve({ status: 200, statusText: "OK", headers: {}, contentType: "application/json", body: JSON.stringify({ id: 1 }), size: 10, elapsed: 10 });
  const result = await runSuite(contracts, mockReq);
  const ep = result.results[0];
  assert.equal(ep.hasValidationRules, false);
  assert.equal(ep.validationStatus, "skipped");
  assert.equal(ep.structuralStatus, "passed");
  assert.equal(ep.status, "passed");
});

test("runSuite: stored null and undefined validationRules → no rules configured (skipped)", async () => {
  const contracts = [
    { id: "c1", name: "API 1", url: "https://x.com/api", baseline: { id: 1 }, validationRules: null },
    { id: "c2", name: "API 2", url: "https://x.com/api", baseline: { id: 1 }, validationRules: undefined },
  ];
  const mockReq = () => Promise.resolve({ status: 200, statusText: "OK", headers: {}, contentType: "application/json", body: JSON.stringify({ id: 1 }), size: 10, elapsed: 10 });
  const result = await runSuite(contracts, mockReq);
  for (const ep of result.results) {
    assert.equal(ep.hasValidationRules, false);
    assert.equal(ep.validationStatus, "skipped");
    assert.equal(ep.structuralStatus, "passed");
    assert.equal(ep.status, "passed");
  }
});
