import { CONTRACTS_KEY } from "../../../utils/constants.js";

/**
 * Clones a validation-rules array so snapshots and rule edits never mutate
 * contract records or in-flight request payloads.
 */
export function cloneRules(rules) {
  if (!Array.isArray(rules)) return null;
  return rules.map((rule) => {
    if (!rule || typeof rule !== "object") return rule;
    return {
      ...rule,
      ...(Array.isArray(rule.allowedValues)
        ? { allowedValues: [...rule.allowedValues] }
        : {}),
      ...(rule.items && typeof rule.items === "object"
        ? { items: { ...rule.items } }
        : {}),
    };
  });
}

export function buildRuleSaveKey({ storageKind, contractId, localId }) {
  return storageKind === "atlas" ? `atlas:${contractId}` : `local:${localId}`;
}

/**
 * Independent guard for asynchronous contract validation operations:
 * validation runs, schema generation, and validation-rule saves.
 *
 * Separate from liveRequestSequence, comparisonGuard, and baselineSaveGuard.
 */
export function createValidationGuard() {
  let workspaceEpoch = 0;
  let validateSequence = 0;
  let generateSequence = 0;
  let ruleSaveSequence = 0;
  let activeValidateToken = null;
  let activeGenerateToken = null;
  let activeRuleSaveToken = null;
  let disposed = false;
  const inFlightRuleSaveKeys = new Set();

  return {
    activate() {
      disposed = false;
    },
    dispose() {
      disposed = true;
      workspaceEpoch += 1;
      activeValidateToken = null;
      activeGenerateToken = null;
      activeRuleSaveToken = null;
    },
    isDisposed() {
      return disposed;
    },
    invalidateWorkspace() {
      workspaceEpoch += 1;
      activeValidateToken = null;
      activeGenerateToken = null;
      activeRuleSaveToken = null;
    },
    invalidateValidationRun() {
      validateSequence += 1;
      activeValidateToken = null;
    },

    // Validation run slot
    beginValidation(snapshot) {
      if (activeValidateToken !== null) return null;
      const token = ++validateSequence;
      const epoch = workspaceEpoch;
      activeValidateToken = token;
      return { token, epoch, snapshot };
    },
    isValidationCurrent(token, epoch) {
      return (
        !disposed && activeValidateToken === token && workspaceEpoch === epoch
      );
    },
    finishValidation(token) {
      if (activeValidateToken !== token) return false;
      activeValidateToken = null;
      return true;
    },

    // Schema generation slot
    beginGeneration(snapshot) {
      if (activeGenerateToken !== null) return null;
      const token = ++generateSequence;
      const epoch = workspaceEpoch;
      activeGenerateToken = token;
      return { token, epoch, snapshot };
    },
    isGenerationCurrent(token, epoch) {
      return (
        !disposed && activeGenerateToken === token && workspaceEpoch === epoch
      );
    },
    finishGeneration(token) {
      if (activeGenerateToken !== token) return false;
      activeGenerateToken = null;
      return true;
    },

    // Rule save slot (persistence finishes for captured contract even after switch)
    beginRuleSave(snapshot) {
      const key = buildRuleSaveKey(snapshot);
      if (activeRuleSaveToken !== null || inFlightRuleSaveKeys.has(key)) {
        return null;
      }
      const token = ++ruleSaveSequence;
      const epoch = workspaceEpoch;
      activeRuleSaveToken = token;
      inFlightRuleSaveKeys.add(key);
      return { token, epoch, key, snapshot };
    },
    canUpdateRuleSaveUi(token, epoch) {
      return (
        !disposed && activeRuleSaveToken === token && workspaceEpoch === epoch
      );
    },
    finishRuleSave(token, key) {
      inFlightRuleSaveKeys.delete(key);
      if (activeRuleSaveToken !== token) return false;
      activeRuleSaveToken = null;
      return true;
    },
  };
}

export async function runGuardedValidation({
  guard,
  snapshot,
  execute,
  onValidatingChange,
  onSuccess,
  onError,
}) {
  const started = guard.beginValidation(snapshot);
  if (!started) return { status: "ignored-duplicate" };

  const { token, epoch, snapshot: captured } = started;
  onValidatingChange?.(true, captured);

  try {
    const result = await execute(captured);
    if (!guard.isValidationCurrent(token, epoch)) return { status: "stale" };
    onSuccess?.(result, captured);
    return { status: "completed", result };
  } catch (error) {
    if (!guard.isValidationCurrent(token, epoch)) return { status: "stale" };
    onError?.(error, captured);
    return { status: "failed", error };
  } finally {
    if (guard.finishValidation(token) && !guard.isDisposed()) {
      onValidatingChange?.(false, captured);
    }
  }
}

export async function runGuardedSchemaGeneration({
  guard,
  snapshot,
  execute,
  onGeneratingChange,
  onSuccess,
  onError,
}) {
  const started = guard.beginGeneration(snapshot);
  if (!started) return { status: "ignored-duplicate" };

  const { token, epoch, snapshot: captured } = started;
  onGeneratingChange?.(true, captured);

  try {
    const rules = await execute(captured);
    if (!guard.isGenerationCurrent(token, epoch)) return { status: "stale" };
    // Newly generated rules replace prior rules, so any pending validation run
    // against previous rules becomes obsolete.
    guard.invalidateValidationRun();
    onSuccess?.(rules, captured);
    return { status: "completed", rules };
  } catch (error) {
    if (!guard.isGenerationCurrent(token, epoch)) return { status: "stale" };
    onError?.(error, captured);
    return { status: "failed", error };
  } finally {
    if (guard.finishGeneration(token) && !guard.isDisposed()) {
      onGeneratingChange?.(false, captured);
    }
  }
}

export async function runGuardedRuleSave({
  guard,
  snapshot,
  persist,
  onPersist,
  onSavingChange,
  onUiSuccess,
  onUiError,
}) {
  const started = guard.beginRuleSave(snapshot);
  if (!started) return { status: "ignored-duplicate" };

  const { token, epoch, key, snapshot: captured } = started;
  onSavingChange?.(true, captured);

  try {
    const persisted = await persist(captured);
    if (!guard.isDisposed()) {
      onPersist?.(persisted, captured);
    }
    if (guard.canUpdateRuleSaveUi(token, epoch)) {
      onUiSuccess?.(persisted, captured);
    }
    return {
      status: guard.canUpdateRuleSaveUi(token, epoch)
        ? "completed"
        : "completed-background",
      persisted,
    };
  } catch (error) {
    if (guard.canUpdateRuleSaveUi(token, epoch)) {
      onUiError?.(error, captured);
    }
    return {
      status: guard.canUpdateRuleSaveUi(token, epoch)
        ? "failed"
        : "failed-background",
      error,
    };
  } finally {
    if (guard.finishRuleSave(token, key) && !guard.isDisposed()) {
      onSavingChange?.(false, captured);
    }
  }
}

/**
 * Updates validationRules for a single LocalStorage-backed `local-*` contract
 * while preserving baseline, body, status, timestamps, and all other records.
 */
export function persistLocalContractRules({
  contracts,
  localId,
  rules,
  storage = globalThis.localStorage,
}) {
  if (!localId || !String(localId).startsWith("local-")) {
    throw new Error("A valid local contract ID is required to save rules locally.");
  }
  const list = Array.isArray(contracts) ? contracts : [];
  const target = list.find((contract) => contract.id === localId);
  if (!target) {
    throw new Error("Local contract not found. Save the baseline first.");
  }
  const updatedContract = {
    ...target,
    validationRules: cloneRules(rules),
  };
  const next = list.map((contract) =>
    contract.id === localId ? updatedContract : contract,
  );
  storage.setItem(CONTRACTS_KEY, JSON.stringify(next));
  return { contract: updatedContract, contracts: next };
}
