import {
  generateLocalEndpointId,
  getEndpointLifecycleStatus,
} from "../../../utils/endpointRegistry.js";
import { normalizeUrl } from "../../../utils/formatters.js";

/**
 * Dedicated operation guard for Live API baseline saves and updates.
 *
 * Separates persistence ownership from active-workspace UI ownership:
 * - An in-flight save always completes for the immutable snapshot it captured.
 * - Switching contracts, editing the URL, starting a new GET request, deleting
 *   the active contract, or unmounting invalidates UI ownership so the stale
 *   completion cannot overwrite another endpoint's baseline, feedback, error,
 *   or loading indicator.
 * - Concurrent duplicate saves for the same contract/URL are blocked
 *   synchronously before React re-renders.
 */
export function buildSaveOperationKey({ contractId, normalizedUrl }) {
  return contractId ? `contract:${contractId}` : `url:${normalizedUrl}`;
}

export function mergeContractRecord(contracts, savedContract, maxItems) {
  const base = Array.isArray(contracts) ? contracts : [];
  const next = [
    savedContract,
    ...base.filter((contract) => contract.id !== savedContract.id),
  ];
  return typeof maxItems === "number" ? next.slice(0, maxItems) : next;
}

export function buildLocalSavedContract({
  snapshot,
  localId,
  savedAt,
  existingContract,
  randomUUIDFn,
}) {
  const preservedRules =
    snapshot.existingValidationRules !== undefined
      ? snapshot.existingValidationRules
      : existingContract?.validationRules !== undefined
        ? existingContract.validationRules
        : null;
  const id = localId || generateLocalEndpointId(randomUUIDFn);
  const existingHasNumericStatus = typeof existingContract?.status === "number";
  const lifecycleStatus = existingContract
    ? getEndpointLifecycleStatus(existingContract)
    : "active";

  return {
    ...(existingContract && typeof existingContract === "object"
      ? existingContract
      : {}),
    id,
    endpointId: id,
    name: snapshot.name,
    url: snapshot.url,
    method: existingContract?.method || "GET",
    normalizedUrl: existingContract?.normalizedUrl || normalizeUrl(snapshot.url),
    description:
      typeof existingContract?.description === "string"
        ? existingContract.description
        : "",
    body: snapshot.body,
    baseline: snapshot.body,
    hasBaseline: snapshot.body !== null && snapshot.body !== undefined && typeof snapshot.body === "object",
    baselineStatus: snapshot.status,
    ...(existingHasNumericStatus
      ? {
          status: snapshot.status,
          registryStatus: lifecycleStatus,
        }
      : {
          status: lifecycleStatus,
        }),
    savedAt,
    createdAt: existingContract?.createdAt || savedAt,
    updatedAt: savedAt,
    isJson: snapshot.isJson,
    storage: "Local",
    validationRules: Array.isArray(preservedRules)
      ? preservedRules.map((rule) =>
          rule && typeof rule === "object" ? { ...rule } : rule,
        )
      : preservedRules ?? null,
  };
}

export function createBaselineSaveGuard() {
  let saveSequence = 0;
  let workspaceEpoch = 0;
  let refreshSequence = 0;
  let activeUiToken = null;
  let disposed = false;
  const inFlightKeys = new Set();

  return {
    activate() {
      disposed = false;
    },
    dispose() {
      disposed = true;
      workspaceEpoch += 1;
      activeUiToken = null;
    },
    isDisposed() {
      return disposed;
    },
    begin(snapshot) {
      const key = buildSaveOperationKey(snapshot);
      if (activeUiToken !== null || inFlightKeys.has(key)) {
        return null;
      }
      const token = ++saveSequence;
      const epoch = workspaceEpoch;
      activeUiToken = token;
      inFlightKeys.add(key);
      return { token, epoch, key, snapshot };
    },
    canUpdateUi(token, epoch) {
      return (
        !disposed && activeUiToken === token && workspaceEpoch === epoch
      );
    },
    invalidateWorkspace() {
      workspaceEpoch += 1;
      activeUiToken = null;
    },
    beginRefresh() {
      return ++refreshSequence;
    },
    isLatestRefresh(refreshToken) {
      return !disposed && refreshToken === refreshSequence;
    },
    finish(token, key) {
      inFlightKeys.delete(key);
      if (activeUiToken !== token) return false;
      activeUiToken = null;
      return true;
    },
    isKeyInFlight(key) {
      return inFlightKeys.has(key);
    },
    isUiActive() {
      return activeUiToken !== null;
    },
  };
}

/**
 * Executes a baseline save under the provided guard.
 * Persistence callbacks (`onPersist`, `refreshContracts`) run against the
 * captured snapshot even if the user switched endpoints mid-flight, while
 * workspace UI callbacks (`onUiSuccess`, `onUiError`, `onRefreshError`,
 * `onSavingChange`) run only while this operation still owns the active UI.
 */
export async function runGuardedBaselineSave({
  guard,
  snapshot,
  persist,
  onPersist,
  refreshContracts,
  onContractsRefreshed,
  onSavingChange,
  onUiSuccess,
  onUiError,
  onRefreshError,
}) {
  const started = guard.begin(snapshot);
  if (!started) return { status: "ignored-duplicate" };

  const { token, epoch, key, snapshot: captured } = started;
  onSavingChange?.(true, captured);

  try {
    const persisted = await persist(captured);
    if (!guard.isDisposed()) {
      guard.beginRefresh();
      onPersist?.(persisted, captured);
    }

    if (guard.canUpdateUi(token, epoch)) {
      onUiSuccess?.(persisted, captured);
    }

    if (typeof refreshContracts === "function") {
      const refreshToken = guard.beginRefresh();
      try {
        const refreshed = await refreshContracts(captured);
        if (guard.isLatestRefresh(refreshToken)) {
          onContractsRefreshed?.(refreshed, captured);
        }
      } catch (refreshError) {
        if (guard.canUpdateUi(token, epoch)) {
          onRefreshError?.(refreshError, captured);
        }
      }
    }

    return {
      status: guard.canUpdateUi(token, epoch)
        ? "completed"
        : "completed-background",
      persisted,
    };
  } catch (error) {
    if (guard.canUpdateUi(token, epoch)) {
      onUiError?.(error, captured);
    }
    return {
      status: guard.canUpdateUi(token, epoch) ? "failed" : "failed-background",
      error,
    };
  } finally {
    if (guard.finish(token, key) && !guard.isDisposed()) {
      onSavingChange?.(false, captured);
    }
  }
}
