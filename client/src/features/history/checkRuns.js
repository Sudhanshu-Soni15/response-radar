export const SOURCE_LABELS = {
  "live-api": "Live API",
  "test-suite": "Test Suite",
};

export const OPERATION_LABELS = {
  "live-structural": "Structural comparison",
  "live-validation": "Contract validation",
  "suite-endpoint": "Suite endpoint check",
};

export const SOURCE_OPTIONS = [
  { value: "", label: "All" },
  { value: "live-api", label: "Live API" },
  { value: "test-suite", label: "Test Suites" },
];

export const OUTCOME_OPTIONS = [
  { value: "", label: "All outcomes" },
  { value: "passed", label: "Passed" },
  { value: "warning", label: "Warning" },
  { value: "failed", label: "Failed" },
  { value: "error", label: "Error" },
  { value: "skipped", label: "Skipped" },
];

export const OUTCOME_DISPLAY = {
  passed: {
    label: "Passed",
    badgeClass: "border-emerald-300 bg-emerald-50 text-emerald-800",
    symbol: "✓",
  },
  warning: {
    label: "Warning",
    badgeClass: "border-amber-300 bg-amber-50 text-amber-800",
    symbol: "!",
  },
  failed: {
    label: "Failed",
    badgeClass: "border-[#B84531]/40 bg-[#F2765B]/15 text-[#8F2916]",
    symbol: "×",
  },
  error: {
    label: "Error",
    badgeClass: "border-rose-300 bg-rose-50 text-rose-800",
    symbol: "!",
  },
  skipped: {
    label: "Skipped",
    badgeClass: "border-[var(--rr-border)] bg-[var(--rr-sunken-surface)] text-[#4E5751]",
    symbol: "—",
  },
  changed: {
    label: "Changed",
    badgeClass: "border-amber-300 bg-amber-50 text-amber-800",
    symbol: "~",
  },
  "not-run": {
    label: "Not run",
    badgeClass: "border-[var(--rr-border)] bg-transparent text-[#68716B]",
    symbol: "·",
  },
};

export function getOutcomeDisplay(status) {
  return (
    OUTCOME_DISPLAY[status] || {
      label: status ? String(status) : "Unknown",
      badgeClass: "border-[var(--rr-border)] bg-[var(--rr-sunken-surface)] text-[#4E5751]",
      symbol: "?",
    }
  );
}

export function formatSourceLabel(source) {
  return SOURCE_LABELS[source] || (source ? String(source) : "Unknown");
}

export function formatOperationLabel(operation) {
  return OPERATION_LABELS[operation] || (operation ? String(operation) : "Check");
}

export function formatBaselineReference(run) {
  if (!run || run.baselineReferenceType === "none") return "None";
  if (
    run.baselineReferenceType === "versioned" &&
    typeof run.baselineVersion === "number" &&
    Number.isFinite(run.baselineVersion)
  ) {
    return `v${run.baselineVersion}`;
  }
  if (run.baselineReferenceType === "legacy") {
    return "Legacy (unversioned)";
  }
  return "None";
}

export function formatDurationMs(value) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    return "—";
  }
  if (value < 1000) return `${Math.round(value)} ms`;
  return `${(value / 1000).toFixed(2)} s`;
}

export function formatByteSize(bytes) {
  if (typeof bytes !== "number" || !Number.isFinite(bytes) || bytes < 0) {
    return "—";
  }
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatEndpointShortId(endpointId) {
  const id = String(endpointId || "");
  if (id.length <= 10) return id || "—";
  return `…${id.slice(-8)}`;
}

export function sortCheckRunsDesc(runs) {
  const list = Array.isArray(runs) ? [...runs] : [];
  return list.sort((a, b) => {
    const timeA = Date.parse(a?.executedAt || a?.createdAt || "");
    const timeB = Date.parse(b?.executedAt || b?.createdAt || "");
    const safeA = Number.isFinite(timeA) ? timeA : 0;
    const safeB = Number.isFinite(timeB) ? timeB : 0;
    if (safeB !== safeA) return safeB - safeA;
    return String(b?.id || "").localeCompare(String(a?.id || ""));
  });
}

export function filterCheckRuns(runs, { source = "", outcome = "" } = {}) {
  const list = Array.isArray(runs) ? runs : [];
  return list.filter((run) => {
    if (source && run?.source !== source) return false;
    if (outcome && run?.outcome !== outcome) return false;
    return true;
  });
}

export function buildCheckRunQueryString({
  source = "",
  outcome = "",
  endpointId = "",
  page = 1,
  limit = 15,
} = {}) {
  const params = new URLSearchParams();
  if (source) params.set("source", source);
  if (outcome) params.set("outcome", outcome);
  if (endpointId) params.set("endpointId", endpointId);
  params.set("page", String(Math.max(1, Number(page) || 1)));
  params.set("limit", String(Math.min(100, Math.max(1, Number(limit) || 15))));
  return params.toString();
}

export function normalizeCheckRunPageResponse(
  data,
  fallbackPage = 1,
  fallbackLimit = 15,
) {
  const checkRuns = Array.isArray(data?.checkRuns) ? data.checkRuns : [];
  const total =
    typeof data?.total === "number" && Number.isFinite(data.total) && data.total >= 0
      ? data.total
      : checkRuns.length;
  const page =
    typeof data?.page === "number" && Number.isFinite(data.page) && data.page >= 1
      ? data.page
      : fallbackPage;
  const limit =
    typeof data?.limit === "number" && Number.isFinite(data.limit) && data.limit >= 1
      ? data.limit
      : fallbackLimit;
  const totalPages =
    typeof data?.totalPages === "number" &&
    Number.isFinite(data.totalPages) &&
    data.totalPages >= 1
      ? data.totalPages
      : Math.max(1, Math.ceil(total / limit));
  return {
    checkRuns,
    total,
    page,
    limit,
    totalPages,
  };
}

export function computePageRange({ total = 0, page = 1, limit = 15, count = 0 } = {}) {
  if (total <= 0 || count <= 0) return { start: 0, end: 0 };
  const start = (Math.max(1, page) - 1) * limit + 1;
  const end = Math.min(total, start + count - 1);
  return { start, end };
}
