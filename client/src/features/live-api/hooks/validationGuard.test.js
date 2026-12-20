import assert from "node:assert/strict";
import test from "node:test";
import { CONTRACTS_KEY } from "../../../utils/constants.js";
import {
  cloneRules,
  createValidationGuard,
  persistLocalContractRules,
  runGuardedRuleSave,
  runGuardedSchemaGeneration,
  runGuardedValidation,
} from "./validationGuard.js";

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function createMemoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  let shouldThrow = false;
  return {
    getItem(key) {
      return data.has(key) ? data.get(key) : null;
    },
    setItem(key, value) {
      if (shouldThrow) throw new Error("QuotaExceededError");
      data.set(key, String(value));
    },
    failNextWrites(flag) {
      shouldThrow = flag;
    },
  };
}

function createValidationHarness({
  databaseMode = "Database Connected",
  initialContracts = [],
  storage = createMemoryStorage(),
} = {}) {
  const guard = createValidationGuard();
  const state = {
    database: databaseMode,
    url: "https://api.example.com/a",
    liveBaseline: null,
    resp: {
      url: "https://api.example.com/a",
      responseId: 1,
      parsed: { id: 1, name: "Alice" },
      isJson: true,
    },
    localRules: [{ path: "id", type: "number", required: true }],
    rulesSaved: false,
    validating: false,
    generatingSchema: false,
    savingRules: false,
    validationResult: null,
    validationError: "",
    contracts: [...initialContracts],
  };

  const invalidateValidation = () => {
    guard.invalidateWorkspace();
    state.validating = false;
    state.generatingSchema = false;
    state.savingRules = false;
  };

  const startValidation = (execute) =>
    runGuardedValidation({
      guard,
      snapshot: {
        contractId: state.liveBaseline?.contractId || null,
        localId: state.liveBaseline?.id || null,
        url: state.resp?.url || "",
        responseId: state.resp?.responseId ?? null,
        body: state.resp?.parsed,
        rules: cloneRules(state.localRules),
      },
      execute,
      onValidatingChange: (next) => {
        state.validating = next;
        if (next) {
          state.validationError = "";
          state.validationResult = null;
        }
      },
      onSuccess: (result) => {
        state.validationResult = result;
        state.validationError = "";
      },
      onError: (err) => {
        state.validationResult = null;
        state.validationError = err.message || "Validation failed.";
      },
    });

  const startGenerateSchema = (execute) =>
    runGuardedSchemaGeneration({
      guard,
      snapshot: {
        contractId: state.liveBaseline?.contractId || null,
        localId: state.liveBaseline?.id || null,
        url: state.resp?.url || "",
        responseId: state.resp?.responseId ?? null,
        body: state.resp?.parsed,
      },
      execute,
      onGeneratingChange: (next) => {
        state.generatingSchema = next;
        if (next) state.validationError = "";
      },
      onSuccess: (rules) => {
        state.validating = false;
        state.localRules = cloneRules(rules);
        state.validationResult = null;
        state.rulesSaved = false;
        state.validationError = "";
      },
      onError: (err) => {
        state.validationError = err.message || "Schema generation failed.";
      },
    });

  const startSaveRules = (persist) => {
    const isAtlasTarget = Boolean(
      state.liveBaseline?.contractId && state.database === "Database Connected",
    );
    const isLocalTarget = Boolean(
      !state.liveBaseline?.contractId &&
        state.liveBaseline?.id?.startsWith("local-"),
    );
    if (!isAtlasTarget && !isLocalTarget) return Promise.resolve({ status: "blocked" });

    return runGuardedRuleSave({
      guard,
      snapshot: {
        storageKind: isAtlasTarget ? "atlas" : "local",
        contractId: isAtlasTarget ? state.liveBaseline.contractId : null,
        localId: isLocalTarget ? state.liveBaseline.id : null,
        url: state.liveBaseline.url,
        rules: cloneRules(state.localRules),
        fallbackContracts: state.contracts,
      },
      persist,
      onSavingChange: (next) => {
        state.savingRules = next;
        if (next) state.validationError = "";
      },
      onPersist: (persisted) => {
        state.contracts = state.contracts.map((c) =>
          c.id === persisted.targetId
            ? persisted.contract || {
                ...c,
                validationRules: cloneRules(persisted.rules),
              }
            : c,
        );
      },
      onUiSuccess: () => {
        state.rulesSaved = true;
        state.validationError = "";
      },
      onUiError: (err) => {
        state.rulesSaved = false;
        state.validationError = err.message || "Rules could not be saved.";
      },
    });
  };

  const loadContract = (contract) => {
    invalidateValidation();
    state.url = contract.url;
    state.liveBaseline = {
      id: contract.id,
      contractId: contract.id?.startsWith("local-") ? null : contract.id,
      url: contract.url,
      name: contract.name,
      body: contract.baseline,
      status: contract.baselineStatus,
      savedAt: contract.updatedAt || contract.savedAt,
      isJson: true,
    };
    state.resp = null;
    if (Array.isArray(contract.validationRules) && contract.validationRules.length > 0) {
      state.localRules = cloneRules(contract.validationRules);
      state.rulesSaved = true;
    } else {
      state.localRules = null;
      state.rulesSaved = false;
    }
    state.validationResult = null;
    state.validationError = "";
  };

  const changeUrl = (newUrl) => {
    invalidateValidation();
    state.url = newUrl;
    state.resp = null;
    state.validationResult = null;
    state.validationError = "";
  };

  const startSend = () => {
    invalidateValidation();
    state.resp = null;
    state.validationResult = null;
    state.validationError = "";
  };

  const updateRule = (index, field, value) => {
    invalidateValidation();
    state.localRules = state.localRules.map((rule, i) =>
      i === index ? { ...rule, [field]: value } : rule,
    );
    state.validationResult = null;
    state.validationError = "";
    state.rulesSaved = false;
  };

  const unmount = () => {
    guard.dispose();
  };

  return {
    guard,
    state,
    storage,
    startValidation,
    startGenerateSchema,
    startSaveRules,
    loadContract,
    changeUrl,
    startSend,
    updateRule,
    unmount,
  };
}

const atlasA = {
  id: "c-a",
  name: "Atlas A",
  url: "https://api.example.com/a",
  baseline: { id: 1 },
  baselineStatus: 200,
  validationRules: [{ path: "id", type: "number", required: true }],
  updatedAt: "2026-12-01T00:00:00.000Z",
};

const atlasB = {
  id: "c-b",
  name: "Atlas B",
  url: "https://api.example.com/b",
  baseline: { title: "hi" },
  baselineStatus: 200,
  validationRules: [{ path: "title", type: "string", required: true }],
  updatedAt: "2026-12-02T00:00:00.000Z",
};

// ── Guarded validation lifecycle tests ───────────────────────────────────────

test("1. Normal validation success updates result and clears loading", async () => {
  const h = createValidationHarness();
  const req = deferred();
  const passResult = { passed: true, issues: [], summary: { total: 1, passed: 1, failed: 0, errors: 0, warnings: 0 } };

  const pending = h.startValidation(() => req.promise);
  assert.equal(h.state.validating, true);
  req.resolve(passResult);

  assert.equal((await pending).status, "completed");
  assert.deepEqual(h.state.validationResult, passResult);
  assert.equal(h.state.validationError, "");
  assert.equal(h.state.validating, false);
});

test("2. Normal validation failure result sets passed:false without validationError", async () => {
  const h = createValidationHarness();
  const failResult = {
    passed: false,
    issues: [{ severity: "error", path: "id", rule: "type", expected: "number", actual: "string", explanation: "Wrong type" }],
    summary: { total: 1, passed: 0, failed: 1, errors: 1, warnings: 0 },
  };

  const outcome = await h.startValidation(async () => failResult);
  assert.equal(outcome.status, "completed");
  assert.equal(h.state.validationResult.passed, false);
  assert.equal(h.state.validationError, "");
  assert.equal(h.state.validating, false);
});

test("3. Validation error handling sets validationError and clears result/loading", async () => {
  const h = createValidationHarness();
  h.state.validationResult = { passed: true, issues: [], summary: { total: 1, passed: 1, failed: 0, errors: 0, warnings: 0 } };

  const outcome = await h.startValidation(async () => {
    throw new Error("Invalid rules: missing type.");
  });
  assert.equal(outcome.status, "failed");
  assert.equal(h.state.validationResult, null);
  assert.equal(h.state.validationError, "Invalid rules: missing type.");
  assert.equal(h.state.validating, false);
});

test("4. Switching contracts while validation is pending ignores stale verdict", async () => {
  const h = createValidationHarness({ initialContracts: [atlasA, atlasB] });
  const reqA = deferred();
  const pendingA = h.startValidation(() => reqA.promise);

  h.loadContract(atlasB);
  reqA.resolve({ passed: true, issues: [], summary: { total: 1, passed: 1, failed: 0, errors: 0, warnings: 0 } });

  assert.equal((await pendingA).status, "stale");
  assert.equal(h.state.validationResult, null);
  assert.deepEqual(h.state.localRules, atlasB.validationRules);
});

test("5. Changing URL while validation is pending discards stale result", async () => {
  const h = createValidationHarness();
  const reqA = deferred();
  const pendingA = h.startValidation(() => reqA.promise);

  h.changeUrl("https://api.example.com/other");
  reqA.resolve({ passed: true, issues: [], summary: { total: 1, passed: 1, failed: 0, errors: 0, warnings: 0 } });

  assert.equal((await pendingA).status, "stale");
  assert.equal(h.state.validationResult, null);
});

test("6. Starting a new GET request while validation is pending discards stale result", async () => {
  const h = createValidationHarness();
  const reqA = deferred();
  const pendingA = h.startValidation(() => reqA.promise);

  h.startSend();
  h.state.resp = { url: "https://api.example.com/a", responseId: 2, parsed: { id: "bad" }, isJson: true };
  reqA.resolve({ passed: true, issues: [], summary: { total: 1, passed: 1, failed: 0, errors: 0, warnings: 0 } });

  assert.equal((await pendingA).status, "stale");
  assert.equal(h.state.validationResult, null);
});

test("7. Editing rules while validation is pending invalidates stale result", async () => {
  const h = createValidationHarness();
  const reqA = deferred();
  let capturedRequired = null;
  const pendingA = h.startValidation((captured) => {
    capturedRequired = captured.rules[0].required;
    return reqA.promise;
  });

  h.updateRule(0, "required", false);
  reqA.resolve({ passed: true, issues: [], summary: { total: 1, passed: 1, failed: 0, errors: 0, warnings: 0 } });

  assert.equal(capturedRequired, true);
  assert.equal(h.state.localRules[0].required, false);
  assert.equal((await pendingA).status, "stale");
  assert.equal(h.state.validationResult, null);
});

test("8. Old validation success cannot overwrite a newer validation result", async () => {
  const h = createValidationHarness({ initialContracts: [atlasA, atlasB] });
  const reqA = deferred();
  const reqB = deferred();
  const resultB = { passed: false, issues: [{ severity: "error", path: "title" }], summary: { total: 1, passed: 0, failed: 1, errors: 1, warnings: 0 } };

  const pendingA = h.startValidation(() => reqA.promise);
  h.loadContract(atlasB);
  h.state.resp = { url: atlasB.url, responseId: 2, parsed: { title: 42 }, isJson: true };
  const pendingB = h.startValidation(() => reqB.promise);

  reqB.resolve(resultB);
  assert.equal((await pendingB).status, "completed");
  reqA.resolve({ passed: true, issues: [], summary: { total: 1, passed: 1, failed: 0, errors: 0, warnings: 0 } });
  assert.equal((await pendingA).status, "stale");

  assert.deepEqual(h.state.validationResult, resultB);
});

test("9. Old validation error cannot replace a newer endpoint's state", async () => {
  const h = createValidationHarness({ initialContracts: [atlasA, atlasB] });
  const reqA = deferred();

  const pendingA = h.startValidation(() => reqA.promise);
  h.loadContract(atlasB);
  reqA.reject(new Error("Stale A failure"));

  assert.equal((await pendingA).status, "stale");
  assert.equal(h.state.validationError, "");
  assert.equal(h.state.validationResult, null);
});

test("10. Old finally cannot clear a newer validation loading state", async () => {
  const h = createValidationHarness({ initialContracts: [atlasA, atlasB] });
  const reqA = deferred();
  const reqB = deferred();

  const pendingA = h.startValidation(() => reqA.promise);
  h.loadContract(atlasB);
  h.state.resp = { url: atlasB.url, responseId: 2, parsed: { title: "ok" }, isJson: true };
  const pendingB = h.startValidation(() => reqB.promise);
  assert.equal(h.state.validating, true);

  reqA.resolve({ passed: true, issues: [], summary: { total: 1, passed: 1, failed: 0, errors: 0, warnings: 0 } });
  assert.equal((await pendingA).status, "stale");
  assert.equal(h.state.validating, true);

  reqB.resolve({ passed: true, issues: [], summary: { total: 1, passed: 1, failed: 0, errors: 0, warnings: 0 } });
  assert.equal((await pendingB).status, "completed");
  assert.equal(h.state.validating, false);
});

test("11. Rapid duplicate validation submissions execute only once synchronously", async () => {
  const h = createValidationHarness();
  const req = deferred();
  let calls = 0;

  const first = h.startValidation(() => {
    calls += 1;
    return req.promise;
  });
  const second = h.startValidation(() => {
    calls += 1;
    return req.promise;
  });

  assert.equal((await second).status, "ignored-duplicate");
  assert.equal(calls, 1);

  req.resolve({ passed: true, issues: [], summary: { total: 1, passed: 1, failed: 0, errors: 0, warnings: 0 } });
  assert.equal((await first).status, "completed");
});

test("12. Schema generation uses current response snapshot and ignores stale switch completions", async () => {
  const h = createValidationHarness({ initialContracts: [atlasA, atlasB] });
  const genA = deferred();
  let capturedBody = null;

  const pendingA = h.startGenerateSchema((captured) => {
    capturedBody = captured.body;
    return genA.promise;
  });

  h.loadContract(atlasB);
  genA.resolve([{ path: "id", type: "number", required: false }]);
  assert.equal((await pendingA).status, "stale");
  assert.deepEqual(capturedBody, { id: 1, name: "Alice" });
  assert.deepEqual(h.state.localRules, atlasB.validationRules);
  assert.equal(h.state.rulesSaved, true);
});

test("13. Switching contracts replaces rules with cloned copies without leaking", () => {
  const h = createValidationHarness({ initialContracts: [atlasA, atlasB] });
  h.loadContract(atlasA);
  assert.deepEqual(h.state.localRules, atlasA.validationRules);

  h.updateRule(0, "required", false);
  // Cached contract record remains untouched
  assert.equal(atlasA.validationRules[0].required, true);

  h.loadContract(atlasB);
  assert.deepEqual(h.state.localRules, atlasB.validationRules);
  assert.equal(h.state.rulesSaved, true);
});

// ── Pure LocalStorage & rule-save persistence tests ──────────────────────────

test("14. LocalStorage rule save updates matching local-* contract", () => {
  const localA = {
    id: "local-1",
    name: "Local A",
    url: "https://api.example.com/a",
    baseline: { id: 1 },
    body: { id: 1 },
    status: 200,
    savedAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    isJson: true,
    storage: "Local",
    validationRules: null,
  };
  const storage = createMemoryStorage({ [CONTRACTS_KEY]: JSON.stringify([localA]) });
  const newRules = [{ path: "id", type: "number", required: true }];

  const result = persistLocalContractRules({
    contracts: [localA],
    localId: "local-1",
    rules: newRules,
    storage,
  });

  assert.deepEqual(result.contract.validationRules, newRules);
  const persisted = JSON.parse(storage.getItem(CONTRACTS_KEY));
  assert.deepEqual(persisted[0].validationRules, newRules);
});

test("15. LocalStorage rule update preserves baseline, body, status, and timestamps", () => {
  const localA = {
    id: "local-1",
    name: "Local A",
    url: "https://api.example.com/a",
    baseline: { id: 1, meta: { ok: true } },
    body: { id: 1, meta: { ok: true } },
    status: 201,
    savedAt: "2026-12-01T10:00:00.000Z",
    updatedAt: "2026-12-01T10:00:00.000Z",
    isJson: true,
    storage: "Local",
    validationRules: null,
  };
  const storage = createMemoryStorage({ [CONTRACTS_KEY]: JSON.stringify([localA]) });

  const result = persistLocalContractRules({
    contracts: [localA],
    localId: "local-1",
    rules: [{ path: "id", type: "number", required: true }],
    storage,
  });

  assert.deepEqual(result.contract.baseline, { id: 1, meta: { ok: true } });
  assert.deepEqual(result.contract.body, { id: 1, meta: { ok: true } });
  assert.equal(result.contract.status, 201);
  assert.equal(result.contract.savedAt, "2026-12-01T10:00:00.000Z");
  assert.equal(result.contract.updatedAt, "2026-12-01T10:00:00.000Z");
});

test("16. LocalStorage save failure leaves existing stored record intact", () => {
  const localA = {
    id: "local-1",
    name: "Local A",
    url: "https://api.example.com/a",
    baseline: { id: 1 },
    status: 200,
    validationRules: [{ path: "id", type: "number", required: false }],
  };
  const storage = createMemoryStorage({ [CONTRACTS_KEY]: JSON.stringify([localA]) });
  storage.failNextWrites(true);

  assert.throws(
    () =>
      persistLocalContractRules({
        contracts: [localA],
        localId: "local-1",
        rules: [{ path: "id", type: "string", required: true }],
        storage,
      }),
    /QuotaExceededError/,
  );

  const persisted = JSON.parse(storage.getItem(CONTRACTS_KEY));
  assert.deepEqual(persisted[0].validationRules, localA.validationRules);
});

test("17. Atlas validation-rule saving uses captured Atlas contract ID and ignores stale UI update on switch", async () => {
  const h = createValidationHarness({
    databaseMode: "Database Connected",
    initialContracts: [atlasA, atlasB],
  });
  h.loadContract(atlasA);
  h.updateRule(0, "required", false);
  const saveReq = deferred();
  let savedId = null;

  const pending = h.startSaveRules((captured) => {
    assert.equal(captured.storageKind, "atlas");
    savedId = captured.contractId;
    return saveReq.promise;
  });

  h.loadContract(atlasB);
  // Dirty B's rules so rulesSaved is false — A's completion must NOT flip B to saved.
  h.updateRule(0, "required", false);
  assert.equal(h.state.rulesSaved, false);

  saveReq.resolve({
    targetId: "c-a",
    contract: { ...atlasA, validationRules: [{ path: "id", type: "number", required: false }] },
    rules: [{ path: "id", type: "number", required: false }],
  });
  const outcome = await pending;

  assert.equal(savedId, "c-a");
  assert.equal(outcome.status, "completed-background");
  assert.equal(h.state.rulesSaved, false);
  assert.equal(h.state.contracts.find((c) => c.id === "c-a").validationRules[0].required, false);
  assert.equal(h.state.contracts.find((c) => c.id === "c-b").validationRules[0].required, true);
});

test("18. LocalStorage rule save for contract A cannot modify contract B", () => {
  const localA = {
    id: "local-a",
    name: "Local A",
    url: "https://api.example.com/a",
    baseline: { a: 1 },
    status: 200,
    validationRules: [{ path: "a", type: "number", required: false }],
  };
  const localB = {
    id: "local-b",
    name: "Local B",
    url: "https://api.example.com/b",
    baseline: { b: "x" },
    status: 200,
    validationRules: [{ path: "b", type: "string", required: true }],
  };
  const storage = createMemoryStorage({
    [CONTRACTS_KEY]: JSON.stringify([localA, localB]),
  });

  const result = persistLocalContractRules({
    contracts: [localA, localB],
    localId: "local-a",
    rules: [{ path: "a", type: "number", required: true }],
    storage,
  });

  const updatedB = result.contracts.find((c) => c.id === "local-b");
  assert.deepEqual(updatedB, localB);
});

test("19. Component unmount invalidates pending validation, generation, and rule-save UI updates", async () => {
  const h = createValidationHarness({ initialContracts: [atlasA] });
  h.loadContract(atlasA);
  h.state.resp = { url: atlasA.url, responseId: 1, parsed: { id: 1 }, isJson: true };
  const valReq = deferred();
  const genReq = deferred();
  const saveReq = deferred();
  let valSuccess = false;
  let genSuccess = false;
  let saveUiSuccess = false;
  let loadingChanges = 0;

  const pVal = runGuardedValidation({
    guard: h.guard,
    snapshot: { url: atlasA.url },
    execute: () => valReq.promise,
    onValidatingChange: () => { loadingChanges += 1; },
    onSuccess: () => { valSuccess = true; },
  });
  const pGen = runGuardedSchemaGeneration({
    guard: h.guard,
    snapshot: { url: atlasA.url },
    execute: () => genReq.promise,
    onSuccess: () => { genSuccess = true; },
  });
  const pSave = runGuardedRuleSave({
    guard: h.guard,
    snapshot: { storageKind: "atlas", contractId: "c-a", rules: [] },
    persist: () => saveReq.promise,
    onUiSuccess: () => { saveUiSuccess = true; },
  });

  h.unmount();

  valReq.resolve({ passed: true, issues: [], summary: { total: 0, passed: 0, failed: 0, errors: 0, warnings: 0 } });
  genReq.resolve([]);
  saveReq.resolve({ targetId: "c-a", contract: atlasA, rules: [] });

  assert.equal((await pVal).status, "stale");
  assert.equal((await pGen).status, "stale");
  assert.equal((await pSave).status, "completed-background");
  assert.equal(valSuccess, false);
  assert.equal(genSuccess, false);
  assert.equal(saveUiSuccess, false);
  assert.equal(loadingChanges, 1);
});
