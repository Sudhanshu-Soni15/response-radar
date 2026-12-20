import assert from "node:assert/strict";
import test from "node:test";
import { createComparisonGuard, runGuardedComparison } from "./comparisonGuard.js";

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function createWorkspaceHarness() {
  const guard = createComparisonGuard();
  const state = {
    url: "https://api.example.com/a",
    endpointName: "Endpoint A",
    resp: { url: "https://api.example.com/a", parsed: { id: 1 } },
    liveBaseline: {
      contractId: "c-a",
      name: "Endpoint A",
      url: "https://api.example.com/a",
      body: { id: 1 },
      savedAt: "2026-12-01T00:00:00.000Z",
    },
    localRules: [{ path: "id", type: "number", required: true }],
    comparison: null,
    comparisonContext: null,
    comparing: false,
    liveError: "",
  };
  let metadataFailureCheck = null;

  const invalidateComparison = () => {
    guard.invalidate();
    state.comparing = false;
  };

  const makeSnapshot = () => ({
    contractId: state.liveBaseline.contractId,
    payload: {
      name: `Live API: ${state.endpointName}`,
      baseline: state.liveBaseline.body,
      latest: state.resp.parsed,
      validationRules: state.localRules.map((rule) => ({ ...rule })),
    },
    context: {
      baselineName: state.liveBaseline.name,
      baselineUrl: state.liveBaseline.url,
      responseUrl: state.resp.url,
      baselineSavedAt: state.liveBaseline.savedAt,
    },
  });

  const startCompare = (execute) =>
    runGuardedComparison({
      guard,
      snapshot: makeSnapshot(),
      execute,
      onComparingChange: (next) => {
        state.comparing = next;
        if (next) state.liveError = "";
      },
      onSuccess: (result, captured, isLatest) => {
        state.comparison = result;
        state.comparisonContext = captured.context;
        metadataFailureCheck = isLatest;
      },
      onError: (err) => {
        state.comparison = null;
        state.comparisonContext = null;
        state.liveError = err.message || "Comparison failed.";
      },
    });

  const loadContract = (next) => {
    invalidateComparison();
    state.url = next.url;
    state.endpointName = next.name;
    state.liveBaseline = next;
    state.resp = null;
    state.comparison = null;
    state.comparisonContext = null;
    state.liveError = "";
  };

  const changeUrl = (newUrl) => {
    invalidateComparison();
    state.url = newUrl;
    state.resp = null;
    state.comparison = null;
    state.comparisonContext = null;
    state.liveError = "";
  };

  const startSend = () => {
    invalidateComparison();
    state.resp = null;
    state.comparison = null;
    state.comparisonContext = null;
    state.liveError = "";
  };

  const startSaveBaseline = () => {
    invalidateComparison();
  };

  const updateRule = (index, field, value) => {
    invalidateComparison();
    state.localRules = state.localRules.map((rule, i) =>
      i === index ? { ...rule, [field]: value } : rule,
    );
  };

  const unmount = () => {
    guard.invalidate();
  };

  const triggerMetadataError = () => {
    if (metadataFailureCheck?.()) {
      state.liveError =
        "Comparison saved, but contract metadata could not be updated.";
    }
  };

  return {
    guard,
    state,
    startCompare,
    loadContract,
    changeUrl,
    startSend,
    startSaveBaseline,
    updateRule,
    unmount,
    triggerMetadataError,
  };
}

const contractB = {
  contractId: "c-b",
  name: "Endpoint B",
  url: "https://api.example.com/b",
  body: { title: "hello" },
  savedAt: "2026-12-02T00:00:00.000Z",
};

test("Test 1: Normal successful comparison updates result, context, and loading state", async () => {
  const h = createWorkspaceHarness();
  const reqA = deferred();
  const resultA = { changes: [], summary: { breaking: 0, added: 0, unchanged: true } };

  const pending = h.startCompare(() => reqA.promise);
  assert.equal(h.state.comparing, true);

  reqA.resolve(resultA);
  const outcome = await pending;

  assert.equal(outcome.status, "completed");
  assert.deepEqual(h.state.comparison, resultA);
  assert.equal(h.state.comparisonContext.baselineName, "Endpoint A");
  assert.equal(h.state.comparisonContext.baselineUrl, "https://api.example.com/a");
  assert.equal(h.state.comparing, false);
  assert.equal(h.state.liveError, "");
});

test("Test 2: Switching contracts during comparison ignores stale result", async () => {
  const h = createWorkspaceHarness();
  const reqA = deferred();

  const pendingA = h.startCompare(() => reqA.promise);
  h.loadContract(contractB);
  assert.equal(h.state.comparing, false);

  reqA.resolve({ changes: [{ path: "id" }], summary: { breaking: 1, added: 0, unchanged: false } });
  const outcomeA = await pendingA;

  assert.equal(outcomeA.status, "stale");
  assert.equal(h.state.comparison, null);
  assert.equal(h.state.comparisonContext, null);
  assert.equal(h.state.liveBaseline.name, "Endpoint B");
});

test("Test 3: Changing URL during comparison leaves result and context invalidated", async () => {
  const h = createWorkspaceHarness();
  const reqA = deferred();

  const pendingA = h.startCompare(() => reqA.promise);
  h.changeUrl("https://api.example.com/b");

  reqA.resolve({ changes: [], summary: { breaking: 0, added: 0, unchanged: true } });
  const outcomeA = await pendingA;

  assert.equal(outcomeA.status, "stale");
  assert.equal(h.state.comparison, null);
  assert.equal(h.state.comparisonContext, null);
  assert.equal(h.state.url, "https://api.example.com/b");
});

test("Test 4: Starting a new GET request during comparison discards stale result", async () => {
  const h = createWorkspaceHarness();
  const reqA = deferred();

  const pendingA = h.startCompare(() => reqA.promise);
  h.startSend();
  h.state.resp = { url: "https://api.example.com/a", parsed: { id: 1, extra: true } };

  reqA.resolve({ changes: [], summary: { breaking: 0, added: 0, unchanged: true } });
  const outcomeA = await pendingA;

  assert.equal(outcomeA.status, "stale");
  assert.equal(h.state.comparison, null);
  assert.equal(h.state.comparisonContext, null);
  assert.deepEqual(h.state.resp.parsed, { id: 1, extra: true });
});

test("Test 5: Stale comparison rejection does not show obsolete error in B", async () => {
  const h = createWorkspaceHarness();
  const reqA = deferred();

  const pendingA = h.startCompare(() => reqA.promise);
  h.loadContract(contractB);

  reqA.reject(new Error("Endpoint A timed out"));
  const outcomeA = await pendingA;

  assert.equal(outcomeA.status, "stale");
  assert.equal(h.state.liveError, "");
  assert.equal(h.state.comparison, null);
  assert.equal(h.state.comparing, false);
});

test("Test 6: Resolving stale comparison A cannot clear loading state of comparison B", async () => {
  const h = createWorkspaceHarness();
  const reqA = deferred();
  const reqB = deferred();
  const resultB = { changes: [], summary: { breaking: 0, added: 0, unchanged: true } };

  const pendingA = h.startCompare(() => reqA.promise);
  h.loadContract(contractB);
  h.state.resp = { url: contractB.url, parsed: { title: "updated" } };
  const pendingB = h.startCompare(() => reqB.promise);
  assert.equal(h.state.comparing, true);

  reqA.resolve({ changes: [{ path: "old" }], summary: { breaking: 1, added: 0, unchanged: false } });
  assert.equal((await pendingA).status, "stale");
  assert.equal(h.state.comparing, true);
  assert.equal(h.state.comparison, null);

  reqB.resolve(resultB);
  assert.equal((await pendingB).status, "completed");
  assert.equal(h.state.comparing, false);
  assert.deepEqual(h.state.comparison, resultB);
  assert.equal(h.state.comparisonContext.baselineName, "Endpoint B");
});

test("Test 7: Rapid duplicate Compare submissions execute only once synchronously", async () => {
  const h = createWorkspaceHarness();
  const req = deferred();
  let submissions = 0;

  const first = h.startCompare(() => {
    submissions += 1;
    return req.promise;
  });
  const second = h.startCompare(() => {
    submissions += 1;
    return req.promise;
  });

  assert.equal((await second).status, "ignored-duplicate");
  assert.equal(submissions, 1);
  assert.equal(h.state.comparing, true);

  req.resolve({ changes: [], summary: { breaking: 0, added: 0, unchanged: true } });
  assert.equal((await first).status, "completed");
  assert.equal(h.state.comparing, false);
});

test("Test 8: New comparison B can start immediately after invalidating A", async () => {
  const h = createWorkspaceHarness();
  const reqA = deferred();
  const reqB = deferred();
  let startedB = false;

  const pendingA = h.startCompare(() => reqA.promise);
  h.loadContract(contractB);
  h.state.resp = { url: contractB.url, parsed: { title: "new" } };

  const pendingB = h.startCompare(() => {
    startedB = true;
    return reqB.promise;
  });

  assert.equal(startedB, true);
  assert.equal(h.state.comparing, true);

  reqB.resolve({ changes: [], summary: { breaking: 0, added: 0, unchanged: true } });
  reqA.resolve({ changes: [{ path: "stale" }], summary: { breaking: 1, added: 0, unchanged: false } });

  assert.equal((await pendingB).status, "completed");
  assert.equal((await pendingA).status, "stale");
  assert.equal(h.state.comparisonContext.baselineName, "Endpoint B");
});

test("Test 9: Starting baseline save/update invalidates in-flight comparison", async () => {
  const h = createWorkspaceHarness();
  const reqA = deferred();

  const pendingA = h.startCompare(() => reqA.promise);
  h.startSaveBaseline();
  assert.equal(h.state.comparing, false);

  reqA.resolve({ changes: [], summary: { breaking: 0, added: 0, unchanged: true } });
  const outcomeA = await pendingA;

  assert.equal(outcomeA.status, "stale");
  assert.equal(h.state.comparison, null);
  assert.equal(h.state.comparisonContext, null);
});

test("Test 10: Editing rules during comparison invalidates stale result and preserves snapshot rules", async () => {
  const h = createWorkspaceHarness();
  const reqA = deferred();
  let capturedRules = null;

  const pendingA = h.startCompare((captured) => {
    capturedRules = captured.payload.validationRules;
    return reqA.promise;
  });
  h.updateRule(0, "required", false);
  assert.equal(capturedRules[0].required, true);
  assert.equal(h.state.localRules[0].required, false);
  assert.equal(h.state.comparing, false);

  reqA.resolve({ changes: [], summary: { breaking: 0, added: 0, unchanged: true } });
  const outcomeA = await pendingA;

  assert.equal(outcomeA.status, "stale");
  assert.equal(h.state.comparison, null);
  assert.equal(h.state.comparisonContext, null);
});

test("Test 11: Active comparison failure displays error and restores loading state", async () => {
  const h = createWorkspaceHarness();
  const reqA = deferred();
  h.state.comparison = { changes: [], summary: { breaking: 0, added: 0, unchanged: true } };

  const pending = h.startCompare(() => reqA.promise);
  assert.equal(h.state.comparing, true);

  reqA.reject(new Error("Comparison service rejected payload."));
  const outcome = await pending;

  assert.equal(outcome.status, "failed");
  assert.equal(h.state.comparison, null);
  assert.equal(h.state.comparisonContext, null);
  assert.equal(h.state.liveError, "Comparison service rejected payload.");
  assert.equal(h.state.comparing, false);
});

test("Test 12: Unmounting invalidates pending comparison without state updates", async () => {
  const h = createWorkspaceHarness();
  const reqA = deferred();
  let successCalled = false;
  let errorCalled = false;
  let comparingUpdates = 0;

  const pending = runGuardedComparison({
    guard: h.guard,
    snapshot: { context: { baselineName: "Endpoint A" } },
    execute: () => reqA.promise,
    onComparingChange: () => {
      comparingUpdates += 1;
    },
    onSuccess: () => {
      successCalled = true;
    },
    onError: () => {
      errorCalled = true;
    },
  });

  assert.equal(comparingUpdates, 1);
  h.unmount();

  reqA.resolve({ changes: [], summary: { breaking: 0, added: 0, unchanged: true } });
  const outcome = await pending;

  assert.equal(outcome.status, "stale");
  assert.equal(successCalled, false);
  assert.equal(errorCalled, false);
  assert.equal(comparingUpdates, 1);
});

test("Post-completion metadata failure is suppressed after endpoint switch or unmount", async () => {
  const h = createWorkspaceHarness();
  const reqA = deferred();

  const pending = h.startCompare(() => reqA.promise);
  reqA.resolve({ changes: [], summary: { breaking: 0, added: 0, unchanged: true } });
  await pending;

  // Still on A: metadata error IS reported.
  h.triggerMetadataError();
  assert.equal(
    h.state.liveError,
    "Comparison saved, but contract metadata could not be updated.",
  );

  // Switch to B: subsequent metadata rejection for A is ignored.
  h.loadContract(contractB);
  h.triggerMetadataError();
  assert.equal(h.state.liveError, "");
});
