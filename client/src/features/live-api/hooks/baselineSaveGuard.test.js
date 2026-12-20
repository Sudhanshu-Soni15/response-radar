import assert from "node:assert/strict";
import test from "node:test";
import {
  buildLocalSavedContract,
  createBaselineSaveGuard,
  mergeContractRecord,
  runGuardedBaselineSave,
} from "./baselineSaveGuard.js";

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function createSaveHarness({ databaseMode = "Database Connected", initialContracts = [] } = {}) {
  const guard = createBaselineSaveGuard();
  const state = {
    database: databaseMode,
    url: "https://api.example.com/a",
    endpointName: "Endpoint A",
    resp: {
      url: "https://api.example.com/a",
      endpointName: "Endpoint A",
      parsed: { id: 1, name: "Alice" },
      status: 200,
      isJson: true,
    },
    liveBaseline: null,
    localRules: null,
    rulesSaved: false,
    comparison: null,
    comparisonContext: null,
    saving: false,
    savingMode: null,
    contracts: [...initialContracts],
    liveError: "",
    baselineFeedback: "",
  };

  const invalidateSaveUi = () => {
    guard.invalidateWorkspace();
    state.saving = false;
    state.savingMode = null;
  };

  const makeSnapshot = () => {
    const responseUrl = state.resp.url.trim();
    const isSameUrl = Boolean(
      state.liveBaseline?.url && state.liveBaseline.url === responseUrl,
    );
    const contractId = isSameUrl ? state.liveBaseline?.contractId || null : null;
    const localId = isSameUrl ? state.liveBaseline?.id || null : null;
    const existingId = state.database === "Database Connected" ? contractId : localId;
    const existingContract = existingId
      ? state.contracts.find((contract) => contract.id === existingId)
      : null;

    return {
      name: state.resp.endpointName || state.endpointName || responseUrl,
      url: responseUrl,
      normalizedUrl: responseUrl,
      body: state.resp.parsed,
      status: state.resp.status,
      savedAt: "2026-12-20T17:00:00.000Z",
      isJson: state.resp.isJson,
      isUpdate: isSameUrl,
      contractId,
      localId,
      databaseMode: state.database,
      existingValidationRules:
        existingContract && Object.hasOwn(existingContract, "validationRules")
          ? Array.isArray(existingContract.validationRules)
            ? existingContract.validationRules.map((rule) => ({ ...rule }))
            : existingContract.validationRules
          : undefined,
      fallbackContracts: state.contracts,
    };
  };

  const startSave = ({ persist, refreshContracts }) => {
    const snapshot = makeSnapshot();
    return runGuardedBaselineSave({
      guard,
      snapshot,
      persist,
      refreshContracts,
      onSavingChange: (next, captured) => {
        state.saving = next;
        state.savingMode = next ? (captured.isUpdate ? "update" : "save") : null;
        if (next) {
          state.liveError = "";
          state.baselineFeedback = "";
        }
      },
      onPersist: (persisted, captured) => {
        const maxItems =
          captured.databaseMode === "Database Connected" ? undefined : 20;
        state.contracts = mergeContractRecord(
          state.contracts,
          persisted.contract,
          maxItems,
        );
      },
      onUiSuccess: (persisted, captured) => {
        state.liveBaseline = {
          name: captured.name,
          url: captured.url,
          body: captured.body,
          status: captured.status,
          savedAt: captured.savedAt,
          isJson: captured.isJson,
          storage: persisted.storage,
          contractId: persisted.contractId,
          id: persisted.id,
        };
        state.comparison = null;
        state.comparisonContext = null;
        state.baselineFeedback =
          captured.databaseMode === "Database Connected"
            ? captured.isUpdate
              ? `Baseline updated for "${captured.name}" in MongoDB Atlas.`
              : `Baseline saved for "${captured.name}" to MongoDB Atlas.`
            : captured.isUpdate
              ? `Baseline updated for "${captured.name}" in LocalStorage (Atlas unavailable).`
              : `Baseline saved for "${captured.name}" to LocalStorage (Atlas unavailable).`;
      },
      onContractsRefreshed: (refreshed) => {
        state.contracts = refreshed;
      },
      onRefreshError: (_err, captured) => {
        state.liveError = `Baseline saved for "${captured.name}", but the contract list could not be refreshed.`;
      },
      onUiError: (error, captured) => {
        state.baselineFeedback = "";
        state.liveError =
          error.message ||
          `Baseline could not be saved for "${captured.name}". Please retry.`;
      },
    });
  };

  const loadContract = (contract) => {
    invalidateSaveUi();
    state.url = contract.url;
    state.endpointName = contract.name;
    state.liveBaseline = {
      name: contract.name,
      url: contract.url,
      body: contract.baseline,
      status: contract.baselineStatus,
      savedAt: contract.updatedAt || contract.savedAt,
      id: contract.id,
      contractId: contract.id?.startsWith("local-") ? null : contract.id,
      storage: contract.id?.startsWith("local-") ? "Local" : "MongoDB Atlas",
      isJson: true,
    };
    state.resp = null;
    state.comparison = null;
    state.comparisonContext = null;
    state.liveError = "";
    state.baselineFeedback = "";
    if (Array.isArray(contract.validationRules) && contract.validationRules.length > 0) {
      state.localRules = contract.validationRules;
      state.rulesSaved = true;
    } else {
      state.localRules = null;
      state.rulesSaved = false;
    }
  };

  const changeUrl = (newUrl) => {
    invalidateSaveUi();
    state.url = newUrl;
    state.resp = null;
    state.comparison = null;
    state.comparisonContext = null;
    state.liveError = "";
    state.baselineFeedback = "";
  };

  const startSend = () => {
    invalidateSaveUi();
    state.resp = null;
    state.comparison = null;
    state.comparisonContext = null;
    state.liveError = "";
    state.baselineFeedback = "";
  };

  return {
    guard,
    state,
    startSave,
    loadContract,
    changeUrl,
    startSend,
  };
}

const contractA = {
  id: "c-a",
  name: "Endpoint A",
  url: "https://api.example.com/a",
  baseline: { id: 1, v: 1 },
  baselineStatus: 200,
  validationRules: [{ path: "id", type: "number", required: true }],
  updatedAt: "2026-12-01T00:00:00.000Z",
};

const contractB = {
  id: "c-b",
  name: "Endpoint B",
  url: "https://api.example.com/b",
  baseline: { title: "hello" },
  baselineStatus: 200,
  validationRules: [{ path: "title", type: "string", required: true }],
  updatedAt: "2026-12-02T00:00:00.000Z",
};

test("1. Normal new baseline save succeeds and refreshes contracts", async () => {
  const h = createSaveHarness();
  const persistReq = deferred();
  const refreshReq = deferred();
  const savedA = { ...contractA, id: "c-new-a", validationRules: null };

  const pending = h.startSave({
    persist: () => persistReq.promise,
    refreshContracts: () => refreshReq.promise,
  });
  assert.equal(h.state.saving, true);
  assert.equal(h.state.savingMode, "save");

  persistReq.resolve({
    contract: savedA,
    contractId: savedA.id,
    id: savedA.id,
    storage: "MongoDB Atlas",
  });
  refreshReq.resolve([savedA]);
  const outcome = await pending;

  assert.equal(outcome.status, "completed");
  assert.equal(h.state.liveBaseline.contractId, "c-new-a");
  assert.equal(h.state.liveBaseline.storage, "MongoDB Atlas");
  assert.match(h.state.baselineFeedback, /Endpoint A/);
  assert.equal(h.state.contracts.length, 1);
  assert.equal(h.state.saving, false);
  assert.equal(h.state.savingMode, null);
});

test("2. Existing baseline update uses the captured contract ID", async () => {
  const h = createSaveHarness({ initialContracts: [contractA, contractB] });
  h.loadContract(contractA);
  h.state.resp = {
    url: contractA.url,
    endpointName: contractA.name,
    parsed: { id: 1, v: 2 },
    status: 200,
    isJson: true,
  };
  let receivedContractId = null;
  const updatedA = { ...contractA, baseline: { id: 1, v: 2 } };

  const pending = h.startSave({
    persist: async (captured) => {
      receivedContractId = captured.contractId;
      return {
        contract: updatedA,
        contractId: updatedA.id,
        id: updatedA.id,
        storage: "MongoDB Atlas",
      };
    },
  });
  assert.equal(h.state.savingMode, "update");
  assert.equal((await pending).status, "completed");
  assert.equal(receivedContractId, "c-a");
  assert.deepEqual(h.state.liveBaseline.body, { id: 1, v: 2 });
  assert.match(h.state.baselineFeedback, /updated for "Endpoint A"/);
});

test("3. Endpoint A save completing after switching to B does not overwrite B's active baseline or feedback", async () => {
  const h = createSaveHarness({ initialContracts: [contractB] });
  const saveA = deferred();
  const savedA = { ...contractA, id: "c-a-created" };

  const pendingA = h.startSave({ persist: () => saveA.promise });
  h.loadContract(contractB);
  assert.equal(h.state.saving, false);

  saveA.resolve({
    contract: savedA,
    contractId: savedA.id,
    id: savedA.id,
    storage: "MongoDB Atlas",
  });
  const outcome = await pendingA;

  assert.equal(outcome.status, "completed-background");
  assert.equal(h.state.liveBaseline.contractId, "c-b");
  assert.equal(h.state.liveBaseline.name, "Endpoint B");
  assert.equal(h.state.baselineFeedback, "");
  assert.equal(h.state.contracts.some((c) => c.id === "c-a-created"), true);
});

test("4. URL change during A's save does not associate A's save result with B", async () => {
  const h = createSaveHarness();
  const saveA = deferred();
  let capturedUrl = null;
  const savedA = { ...contractA, id: "c-a-1" };

  const pendingA = h.startSave({
    persist: (captured) => {
      capturedUrl = captured.url;
      return saveA.promise;
    },
  });
  h.changeUrl("https://api.example.com/b");
  saveA.resolve({
    contract: savedA,
    contractId: savedA.id,
    id: savedA.id,
    storage: "MongoDB Atlas",
  });
  const outcome = await pendingA;

  assert.equal(capturedUrl, "https://api.example.com/a");
  assert.equal(outcome.status, "completed-background");
  assert.equal(h.state.url, "https://api.example.com/b");
  assert.equal(h.state.resp, null);
  assert.equal(h.state.liveBaseline, null);
  assert.equal(h.state.baselineFeedback, "");
});

test("5. New GET request during an in-flight save is not overwritten by the old save", async () => {
  const h = createSaveHarness();
  const saveA = deferred();
  const savedA = { ...contractA, id: "c-a-old" };

  const pendingA = h.startSave({ persist: () => saveA.promise });
  h.startSend();
  h.state.resp = {
    url: "https://api.example.com/a",
    endpointName: "Endpoint A",
    parsed: { id: 99, fresh: true },
    status: 200,
    isJson: true,
  };

  saveA.resolve({
    contract: savedA,
    contractId: savedA.id,
    id: savedA.id,
    storage: "MongoDB Atlas",
  });
  const outcome = await pendingA;

  assert.equal(outcome.status, "completed-background");
  assert.deepEqual(h.state.resp.parsed, { id: 99, fresh: true });
  assert.equal(h.state.liveBaseline, null);
  assert.equal(h.state.contracts[0].id, "c-a-old");
});

test("6. Old save completion cannot clear a newer save's loading state", async () => {
  const h = createSaveHarness({ initialContracts: [contractB] });
  const saveA = deferred();
  const saveB = deferred();

  const pendingA = h.startSave({ persist: () => saveA.promise });
  h.loadContract(contractB);
  h.state.resp = {
    url: contractB.url,
    endpointName: contractB.name,
    parsed: { title: "v2" },
    status: 200,
    isJson: true,
  };
  const pendingB = h.startSave({ persist: () => saveB.promise });
  assert.equal(h.state.saving, true);
  assert.equal(h.state.savingMode, "update");

  saveA.resolve({
    contract: { ...contractA, id: "c-a-slow" },
    contractId: "c-a-slow",
    id: "c-a-slow",
    storage: "MongoDB Atlas",
  });
  assert.equal((await pendingA).status, "completed-background");
  assert.equal(h.state.saving, true);
  assert.equal(h.state.savingMode, "update");

  saveB.resolve({
    contract: { ...contractB, baseline: { title: "v2" } },
    contractId: "c-b",
    id: "c-b",
    storage: "MongoDB Atlas",
  });
  assert.equal((await pendingB).status, "completed");
  assert.equal(h.state.saving, false);
  assert.equal(h.state.liveBaseline.contractId, "c-b");
});

test("7. Rapid repeated saves for the same endpoint do not execute duplicate operations", async () => {
  const h = createSaveHarness();
  const saveA = deferred();
  let calls = 0;

  const first = h.startSave({
    persist: () => {
      calls += 1;
      return saveA.promise;
    },
  });
  const second = h.startSave({
    persist: () => {
      calls += 1;
      return saveA.promise;
    },
  });

  assert.equal((await second).status, "ignored-duplicate");
  assert.equal(calls, 1);

  saveA.resolve({
    contract: contractA,
    contractId: "c-a",
    id: "c-a",
    storage: "MongoDB Atlas",
  });
  assert.equal((await first).status, "completed");
  assert.equal(h.state.saving, false);
});

test("8. Atlas save failure shows error and never displays false success", async () => {
  const h = createSaveHarness();
  const outcome = await h.startSave({
    persist: async () => {
      throw new Error("Database is unavailable.");
    },
  });

  assert.equal(outcome.status, "failed");
  assert.equal(h.state.baselineFeedback, "");
  assert.equal(h.state.liveError, "Database is unavailable.");
  assert.equal(h.state.liveBaseline, null);
  assert.equal(h.state.contracts.length, 0);
  assert.equal(h.state.saving, false);
});

test("9. Existing baseline remains intact after a failed update", async () => {
  const h = createSaveHarness({ initialContracts: [contractA] });
  h.loadContract(contractA);
  h.state.resp = {
    url: contractA.url,
    endpointName: contractA.name,
    parsed: { id: 1, broken: true },
    status: 200,
    isJson: true,
  };

  const outcome = await h.startSave({
    persist: async () => {
      throw new Error("503 Atlas unavailable");
    },
  });

  assert.equal(outcome.status, "failed");
  assert.deepEqual(h.state.liveBaseline.body, { id: 1, v: 1 });
  assert.equal(h.state.liveBaseline.contractId, "c-a");
  assert.equal(h.state.baselineFeedback, "");
  assert.equal(h.state.liveError, "503 Atlas unavailable");
});

test("10. LocalStorage fallback preserves existing other endpoint records", async () => {
  const localB = {
    id: "local-b",
    name: "Local B",
    url: "https://api.example.com/b",
    baseline: { ok: true },
    body: { ok: true },
    validationRules: [{ path: "ok", type: "boolean", required: true }],
  };
  const h = createSaveHarness({
    databaseMode: "Unavailable",
    initialContracts: [localB],
  });

  const outcome = await h.startSave({
    persist: async (captured) => {
      const saved = buildLocalSavedContract({
        snapshot: captured,
        localId: "local-a",
        savedAt: captured.savedAt,
        existingContract: null,
      });
      return { contract: saved, contractId: null, id: saved.id, storage: "Local" };
    },
  });

  assert.equal(outcome.status, "completed");
  assert.equal(h.state.contracts.length, 2);
  assert.equal(h.state.contracts.some((c) => c.id === "local-b"), true);
  assert.equal(h.state.contracts.some((c) => c.id === "local-a"), true);
  assert.equal(h.state.liveBaseline.storage, "Local");
});

test("11. LocalStorage baseline update preserves existing validation rules", async () => {
  const localA = {
    id: "local-a",
    name: "Local A",
    url: "https://api.example.com/a",
    baseline: { id: 1, v: 1 },
    body: { id: 1, v: 1 },
    baselineStatus: 200,
    validationRules: [{ path: "id", type: "number", required: true }],
    updatedAt: "2026-12-01T00:00:00.000Z",
  };
  const h = createSaveHarness({
    databaseMode: "Unavailable",
    initialContracts: [localA],
  });
  h.loadContract(localA);
  h.state.resp = {
    url: localA.url,
    endpointName: localA.name,
    parsed: { id: 1, v: 2 },
    status: 200,
    isJson: true,
  };

  const outcome = await h.startSave({
    persist: async (captured) => {
      const saved = buildLocalSavedContract({
        snapshot: captured,
        localId: captured.localId,
        savedAt: captured.savedAt,
        existingContract: localA,
      });
      return { contract: saved, contractId: null, id: saved.id, storage: "Local" };
    },
  });

  assert.equal(outcome.status, "completed");
  const updated = h.state.contracts.find((c) => c.id === "local-a");
  assert.deepEqual(updated.baseline, { id: 1, v: 2 });
  assert.deepEqual(updated.validationRules, [
    { path: "id", type: "number", required: true },
  ]);
});

test("12. Switching endpoints never transfers validation rules between contracts", () => {
  const h = createSaveHarness({ initialContracts: [contractA, contractB] });
  h.loadContract(contractA);
  assert.deepEqual(h.state.localRules, contractA.validationRules);

  h.loadContract(contractB);
  assert.deepEqual(h.state.localRules, contractB.validationRules);
  assert.equal(h.state.liveBaseline.contractId, "c-b");
});

test("13. Saving A refreshes contracts list without automatically selecting A over B", async () => {
  const h = createSaveHarness({ initialContracts: [contractB] });
  const saveA = deferred();
  const refreshA = deferred();
  const savedA = { ...contractA, id: "c-a-refreshed" };

  const pendingA = h.startSave({
    persist: () => saveA.promise,
    refreshContracts: () => refreshA.promise,
  });
  h.loadContract(contractB);

  saveA.resolve({
    contract: savedA,
    contractId: savedA.id,
    id: savedA.id,
    storage: "MongoDB Atlas",
  });
  refreshA.resolve([savedA, contractB]);
  const outcome = await pendingA;

  assert.equal(outcome.status, "completed-background");
  assert.equal(h.state.contracts.length, 2);
  assert.equal(h.state.contracts.some((c) => c.id === "c-a-refreshed"), true);
  assert.equal(h.state.liveBaseline.contractId, "c-b");
  assert.equal(h.state.url, contractB.url);
  assert.deepEqual(h.state.localRules, contractB.validationRules);
});

test("14. Two concurrent saves for separate endpoints cannot corrupt each other's UI or refresh order", async () => {
  const h = createSaveHarness({ initialContracts: [contractA, contractB] });
  h.loadContract(contractA);
  h.state.resp = {
    url: contractA.url,
    endpointName: contractA.name,
    parsed: { id: 1, v: "a2" },
    status: 200,
    isJson: true,
  };
  const saveA = deferred();
  const refreshA = deferred();
  const saveB = deferred();
  const refreshB = deferred();

  const updatedA = { ...contractA, baseline: { id: 1, v: "a2" } };
  const updatedB = { ...contractB, baseline: { title: "b2" } };

  const pendingA = h.startSave({
    persist: () => saveA.promise,
    refreshContracts: () => refreshA.promise,
  });

  h.loadContract(contractB);
  h.state.resp = {
    url: contractB.url,
    endpointName: contractB.name,
    parsed: { title: "b2" },
    status: 200,
    isJson: true,
  };
  const pendingB = h.startSave({
    persist: () => saveB.promise,
    refreshContracts: () => refreshB.promise,
  });

  saveA.resolve({ contract: updatedA, contractId: "c-a", id: "c-a", storage: "MongoDB Atlas" });
  saveB.resolve({ contract: updatedB, contractId: "c-b", id: "c-b", storage: "MongoDB Atlas" });

  // Stale refresh for A returns AFTER B saved and refreshed — must NOT overwrite B's list.
  refreshB.resolve([updatedB, updatedA]);
  refreshA.resolve([updatedA, contractB]);

  assert.equal((await pendingA).status, "completed-background");
  assert.equal((await pendingB).status, "completed");
  assert.equal(h.state.liveBaseline.contractId, "c-b");
  assert.deepEqual(h.state.liveBaseline.body, { title: "b2" });
  assert.match(h.state.baselineFeedback, /Endpoint B/);
  assert.deepEqual(
    h.state.contracts.find((c) => c.id === "c-b").baseline,
    { title: "b2" },
  );
  assert.deepEqual(
    h.state.contracts.find((c) => c.id === "c-a").baseline,
    { id: 1, v: "a2" },
  );
});
