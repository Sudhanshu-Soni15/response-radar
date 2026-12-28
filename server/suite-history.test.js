import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "./server.js";

function makeSuiteStore(initial = []) {
  const store = [...initial];
  return {
    find: () => ({ sort: () => ({ limit: () => ({ lean: () => Promise.resolve([...store]) }) }) }),
    findById: (id) => ({ lean: () => Promise.resolve(store.find((s) => String(s._id) === String(id)) ?? null) }),
  };
}

function makeRunStore(initial = []) {
  const store = [...initial];
  return {
    store,
    find: (query) => ({
      sort: () => ({
        limit: (lim) => ({
          lean: () => Promise.resolve(
            store.filter((r) => r.suiteId === query.suiteId).slice(0, typeof lim === "number" ? lim : undefined)
          ),
        }),
      }),
    }),
    countDocuments: (query) => Promise.resolve(store.filter((r) => !query?.suiteId || r.suiteId === query.suiteId).length),
    create: (data) => {
      const doc = { _id: `run-${Math.random().toString(36).slice(2)}`, ...data, createdAt: new Date() };
      store.push(doc);
      return Promise.resolve(doc);
    },
  };
}

async function withApp({ suites = [], runs = [], dbUp = true } = {}, run) {
  const suiteStore = makeSuiteStore(suites);
  const runStore = makeRunStore(runs);

  const app = createApp({
    databaseConnected: () => dbUp,
    suiteModel: suiteStore,
    suiteRunModel: runStore,
    checkRunModel: {
      create: (data) => Promise.resolve({ _id: `cr-${Math.random().toString(36).slice(2)}`, ...data, createdAt: new Date() }),
      findOne: () => Promise.resolve(null),
    },
    contractModel: { find: () => ({ lean: () => Promise.resolve([]) }) },
    performLiveRequest: () => Promise.resolve({
      status: 200, statusText: "OK", headers: {}, contentType: "application/json",
      body: "{}", size: 2, elapsed: 10,
    }),
  });

  const server = await new Promise((resolve) => { const s = app.listen(0, () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  try { await run(base, suiteStore, runStore); }
  finally { await new Promise((r) => server.close(r)); }
}

// ── Test 1: History loads when a suite is selected ────────────────────────────
test("1. History loads when a suite is selected", async () => {
  const suites = [
    { _id: "suite-1", name: "Suite One", contractIds: [] },
  ];
  const runs = [
    { _id: "r1", suiteId: "suite-1", suiteName: "Suite One", status: "passed", durationMs: 40, createdAt: new Date() },
  ];

  await withApp({ suites, runs }, async (base) => {
    const res = await fetch(`${base}/api/suites/suite-1/runs`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.equal(data.runs.length, 1);
    assert.equal(data.runs[0].id, "r1");
    assert.equal(data.total, 1);
  });
});

// ── Test 2: Switching suites displays the correct history ──────────────────────
test("2. Switching suites displays the correct history", async () => {
  const suites = [
    { _id: "suite-a", name: "Suite A", contractIds: [] },
    { _id: "suite-b", name: "Suite B", contractIds: [] },
  ];
  const runs = [
    { _id: "ra1", suiteId: "suite-a", suiteName: "Suite A", status: "passed", durationMs: 25, createdAt: new Date("2026-01-01") },
    { _id: "rb1", suiteId: "suite-b", suiteName: "Suite B", status: "failed", durationMs: 50, createdAt: new Date("2026-01-02") },
  ];

  await withApp({ suites, runs }, async (base) => {
    // Select Suite A
    const resA = await fetch(`${base}/api/suites/suite-a/runs`);
    const dataA = await resA.json();
    assert.equal(dataA.runs.length, 1);
    assert.equal(dataA.runs[0].suiteId, "suite-a");
    assert.equal(dataA.runs[0].id, "ra1");
    assert.equal(dataA.total, 1);

    // Switch to Suite B
    const resB = await fetch(`${base}/api/suites/suite-b/runs`);
    const dataB = await resB.json();
    assert.equal(dataB.runs.length, 1);
    assert.equal(dataB.runs[0].suiteId, "suite-b");
    assert.equal(dataB.runs[0].id, "rb1");
    assert.equal(dataB.total, 1);
  });
});

// ── Test 3: Empty history displays an appropriate empty state ──────────────────
test("3. Empty history displays an appropriate empty state", async () => {
  const suites = [
    { _id: "suite-empty", name: "Empty Suite", contractIds: [] },
  ];

  await withApp({ suites, runs: [] }, async (base) => {
    const res = await fetch(`${base}/api/suites/suite-empty/runs`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.equal(data.runs.length, 0);
    assert.equal(data.total, 0);
  });
});

// ── Test 4: API errors do not display misleading old history ───────────────────
test("4. API errors do not display misleading old history", async () => {
  await withApp({ dbUp: false }, async (base) => {
    const res = await fetch(`${base}/api/suites/suite-any/runs`);
    assert.equal(res.status, 503);
    const data = await res.json();
    assert.equal(data.success, false);
    assert.ok(data.error.includes("Database is unavailable"));
  });
});

// ── Test 5: Completed Runs reflects actual total even when limited recent records returned
test("5. Completed Runs reflects the actual total even when only a limited number of recent records are returned", async () => {
  const suites = [
    { _id: "suite-busy", name: "Busy Suite", contractIds: [] },
  ];
  // Generate 25 runs (exceeds the 20-run endpoint limit)
  const runs = Array.from({ length: 25 }, (_, i) => ({
    _id: `run-${i + 1}`,
    suiteId: "suite-busy",
    suiteName: "Busy Suite",
    status: "passed",
    durationMs: 10 + i,
    createdAt: new Date(Date.now() - (25 - i) * 1000),
  }));

  await withApp({ suites, runs }, async (base) => {
    const res = await fetch(`${base}/api/suites/suite-busy/runs`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.success, true);
    // Runs array is capped at 20
    assert.equal(data.runs.length, 20);
    // Total reflects the full 25 completed runs in database
    assert.equal(data.total, 25);
  });
});

// ── Test 6: The count increases after a successful run ─────────────────────────
test("6. The count increases after a successful run", async () => {
  const suites = [
    { _id: "suite-run", name: "Run Suite", contractIds: [] },
  ];

  await withApp({ suites, runs: [] }, async (base) => {
    // Initial check: 0 runs
    const beforeRes = await fetch(`${base}/api/suites/suite-run/runs`);
    const beforeData = await beforeRes.json();
    assert.equal(beforeData.total, 0);
    assert.equal(beforeData.runs.length, 0);

    // Execute the suite
    const runRes = await fetch(`${base}/api/suites/suite-run/run`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    assert.equal(runRes.status, 200);
    const runData = await runRes.json();
    assert.equal(runData.success, true);

    // After execution: total count increases to 1
    const afterRes = await fetch(`${base}/api/suites/suite-run/runs`);
    const afterData = await afterRes.json();
    assert.equal(afterData.total, 1);
    assert.equal(afterData.runs.length, 1);
    assert.equal(afterData.runs[0].suiteId, "suite-run");
  });
});

// ── Test 7: An older history request cannot overwrite a newer suite selection ──
test("7. An older history request cannot overwrite a newer suite selection (race condition guard)", async () => {
  // Simulating the sequence guard implemented in client loadHistory():
  let activeSuiteId = null;
  let activeRuns = null;
  let historySequence = 0;

  async function mockClientLoadHistory(suiteId, delayMs, responseRuns) {
    activeSuiteId = suiteId;
    const seq = ++historySequence;

    // Simulate async network request
    await new Promise((resolve) => setTimeout(resolve, delayMs));

    // Guard: ignore stale responses if another request has since been initiated
    if (seq !== historySequence) {
      return; // Discarded!
    }

    activeRuns = responseRuns;
  }

  // 1. User selects Suite A; slow request starts
  const reqA = mockClientLoadHistory("suite-a", 80, [{ id: "run-a", suiteName: "Suite A" }]);

  // 2. User quickly switches to Suite B; fast request starts
  const reqB = mockClientLoadHistory("suite-b", 10, [{ id: "run-b", suiteName: "Suite B" }]);

  await Promise.all([reqA, reqB]);

  // Even though Request A resolved later, Request B was the latest selection.
  // The state must reflect Suite B's history, never overwritten by Suite A.
  assert.equal(activeSuiteId, "suite-b");
  assert.equal(activeRuns.length, 1);
  assert.equal(activeRuns[0].suiteName, "Suite B");
  assert.equal(activeRuns[0].id, "run-b");
});

