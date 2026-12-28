import { normalizeUrl } from "./formatters.js";

let localIdCounter = 0;

/**
 * Generates a collision-safe `local-*` ID for offline LocalStorage endpoints.
 * Prefers `crypto.randomUUID()` when available; falls back to timestamp +
 * monotonic counter + random entropy so rapid calls never collide.
 */
export function generateLocalEndpointId(randomUUIDFn) {
  const uuidGenerator =
    typeof randomUUIDFn === "function"
      ? randomUUIDFn
      : typeof globalThis.crypto?.randomUUID === "function"
        ? () => globalThis.crypto.randomUUID()
        : null;

  if (uuidGenerator) {
    try {
      const uuid = uuidGenerator();
      if (uuid && typeof uuid === "string") {
        return `local-${uuid}`;
      }
    } catch {
      // Fall through to deterministic monotonic fallback
    }
  }

  localIdCounter += 1;
  const stamp = Date.now().toString(36);
  const seq = localIdCounter.toString(36);
  const entropy = Math.random().toString(36).slice(2, 10);
  return `local-${stamp}-${seq}-${entropy}`;
}

export function getEndpointId(contract) {
  return contract?.id || contract?.endpointId || null;
}

export function isLocalEndpointId(id) {
  return typeof id === "string" && id.startsWith("local-");
}

export function getEndpointLifecycleStatus(contract) {
  if (contract?.status === "archived" || contract?.registryStatus === "archived") {
    return "archived";
  }
  return "active";
}

export function isEndpointArchived(contract) {
  return getEndpointLifecycleStatus(contract) === "archived";
}

export function getEndpointMethod(contract) {
  if (typeof contract?.method === "string" && contract.method.trim()) {
    return contract.method.trim().toUpperCase();
  }
  return "GET";
}

export function getEndpointBaselineStatusCode(contract) {
  if (typeof contract?.baselineStatus === "number" && Number.isFinite(contract.baselineStatus)) {
    return contract.baselineStatus;
  }
  // Legacy LocalStorage records stored the HTTP code on `status`.
  if (typeof contract?.status === "number" && Number.isFinite(contract.status)) {
    return contract.status;
  }
  return null;
}

export function hasApprovedBaseline(contract) {
  if (!contract) return false;
  if (typeof contract.hasBaseline === "boolean") {
    return contract.hasBaseline;
  }
  return (
    contract.baseline !== null &&
    contract.baseline !== undefined &&
    typeof contract.baseline === "object"
  );
}

export function getEndpointDuplicateKey(contract) {
  return `${getEndpointMethod(contract)} ${normalizeUrl(contract?.url || "")}`;
}

export function buildDuplicateCounts(contracts) {
  const counts = new Map();
  for (const contract of Array.isArray(contracts) ? contracts : []) {
    const key = getEndpointDuplicateKey(contract);
    if (!normalizeUrl(contract?.url || "")) continue;
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return counts;
}

export function isDuplicateEndpoint(contract, duplicateCounts) {
  if (!duplicateCounts || !contract) return false;
  return (duplicateCounts.get(getEndpointDuplicateKey(contract)) || 0) > 1;
}

export function findEndpointsByUrl(contracts, url, { includeArchived = false } = {}) {
  const target = normalizeUrl(url);
  if (!target) return [];
  return (Array.isArray(contracts) ? contracts : []).filter((contract) => {
    if (!includeArchived && isEndpointArchived(contract)) return false;
    return normalizeUrl(contract?.url || "") === target;
  });
}

export function filterEndpoints(contracts, { search = "", showArchived = false } = {}) {
  const needle = typeof search === "string" ? search.trim().toLowerCase() : "";
  return (Array.isArray(contracts) ? contracts : []).filter((contract) => {
    if (!showArchived && isEndpointArchived(contract)) return false;
    if (!needle) return true;
    const haystack = [
      contract?.name,
      contract?.url,
      contract?.description,
      getEndpointId(contract),
    ]
      .filter((v) => typeof v === "string")
      .join(" ")
      .toLowerCase();
    return haystack.includes(needle);
  });
}

/**
 * Evaluates a manual URL edit against known endpoints without ever silently
 * auto-selecting an endpoint. Callers must clear any prior endpoint selection
 * and present `matchingEndpoints` for explicit ID-based choice.
 */
export function resolveUrlEditSelection({ contracts, newUrl }) {
  const matches = findEndpointsByUrl(contracts, newUrl, { includeArchived: false });
  return {
    selectedBaseline: null,
    clearEndpointAssociation: true,
    matchingEndpoints: matches,
  };
}

export function buildLocalRegisteredEndpoint({
  name,
  url,
  method = "GET",
  description = "",
  now = new Date().toISOString(),
  randomUUIDFn,
}) {
  const trimmedName = typeof name === "string" ? name.trim() : "";
  const trimmedUrl = typeof url === "string" ? url.trim() : "";
  const id = generateLocalEndpointId(randomUUIDFn);
  return {
    id,
    endpointId: id,
    name: trimmedName,
    url: trimmedUrl,
    method: String(method || "GET").trim().toUpperCase(),
    normalizedUrl: normalizeUrl(trimmedUrl),
    description: typeof description === "string" ? description.trim() : "",
    status: "active",
    hasBaseline: false,
    baseline: null,
    baselineStatus: null,
    validationRules: null,
    lastComparisonResult: null,
    isJson: false,
    storage: "Local",
    savedAt: null,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Updates lifecycle status (`active` | `archived`) on a `local-*` contract
 * while preserving baseline, HTTP baselineStatus (including legacy numeric
 * `status`), validation rules, timestamps, and all other LocalStorage records.
 */
export function updateLocalContractStatus(
  contracts,
  localId,
  nextStatus,
  now = new Date().toISOString(),
) {
  if (!isLocalEndpointId(localId)) {
    throw new Error("A valid local endpoint ID is required for offline updates.");
  }
  if (nextStatus !== "active" && nextStatus !== "archived") {
    throw new Error(`Invalid endpoint status "${String(nextStatus)}".`);
  }
  const list = Array.isArray(contracts) ? contracts : [];
  let updatedRecord = null;
  const next = list.map((contract) => {
    if (getEndpointId(contract) !== localId) return contract;
    const isLegacyNumericStatus = typeof contract.status === "number";
    updatedRecord = {
      ...contract,
      ...(isLegacyNumericStatus
        ? {
            baselineStatus: contract.baselineStatus ?? contract.status,
            registryStatus: nextStatus,
          }
        : {
            status: nextStatus,
          }),
      updatedAt: now,
    };
    return updatedRecord;
  });
  if (!updatedRecord) {
    throw new Error("Local endpoint not found.");
  }
  return { contract: updatedRecord, contracts: next };
}
