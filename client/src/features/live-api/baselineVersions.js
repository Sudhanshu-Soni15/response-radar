/**
 * Pure helpers for baseline version metadata extraction, sorting, active
 * version identification, and response normalization.
 */

export function extractBaselineVersionMeta(contract) {
  const hasBaseline = Boolean(
    contract &&
      (typeof contract.hasBaseline === "boolean"
        ? contract.hasBaseline
        : contract.baseline !== null &&
          contract.baseline !== undefined &&
          typeof contract.baseline === "object"),
  );
  return {
    hasBaseline,
    activeBaselineVersionId: contract?.activeBaselineVersionId
      ? String(contract.activeBaselineVersionId)
      : null,
    activeBaselineVersion:
      typeof contract?.activeBaselineVersion === "number" &&
      Number.isInteger(contract.activeBaselineVersion)
        ? contract.activeBaselineVersion
        : null,
    baselineVersionCounter:
      typeof contract?.baselineVersionCounter === "number" &&
      Number.isInteger(contract.baselineVersionCounter)
        ? contract.baselineVersionCounter
        : 0,
  };
}

export function formatBaselineVersionLabel({ activeBaselineVersion, hasBaseline } = {}) {
  if (typeof activeBaselineVersion === "number" && activeBaselineVersion >= 1) {
    return `v${activeBaselineVersion}`;
  }
  if (hasBaseline) {
    return "Legacy (unversioned)";
  }
  return "None";
}

export function sortBaselineVersionsDesc(versions) {
  if (!Array.isArray(versions)) return [];
  return [...versions].sort((a, b) => (Number(b?.version) || 0) - (Number(a?.version) || 0));
}

export function isVersionActive(version, activeVersionId = null) {
  if (!version || typeof version !== "object") return false;
  if (activeVersionId) {
    const id = version.id ?? version.versionId ?? null;
    if (id !== null) {
      return String(id) === String(activeVersionId);
    }
  }
  return Boolean(version.active);
}

export function normalizeBaselineHistoryResponse(data, fallbackActiveId = null) {
  if (!data || typeof data !== "object" || data.success !== true) {
    return {
      endpointId: null,
      activeBaselineVersionId: fallbackActiveId,
      activeBaselineVersion: null,
      baselineVersionCounter: 0,
      total: 0,
      versions: [],
    };
  }
  const activeId = data.activeBaselineVersionId
    ? String(data.activeBaselineVersionId)
    : fallbackActiveId;
  const rawVersions = Array.isArray(data.versions) ? data.versions : [];
  const versions = sortBaselineVersionsDesc(rawVersions).map((item) => ({
    ...item,
    id: String(item.id ?? item.versionId ?? ""),
    versionId: String(item.versionId ?? item.id ?? ""),
    active: isVersionActive(item, activeId),
  }));
  return {
    endpointId: data.endpointId ? String(data.endpointId) : null,
    activeBaselineVersionId: activeId,
    activeBaselineVersion:
      typeof data.activeBaselineVersion === "number"
        ? data.activeBaselineVersion
        : null,
    baselineVersionCounter:
      typeof data.baselineVersionCounter === "number"
        ? data.baselineVersionCounter
        : 0,
    total: typeof data.total === "number" ? data.total : versions.length,
    versions,
  };
}
