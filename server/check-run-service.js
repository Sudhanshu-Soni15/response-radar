import mongoose from "mongoose";
import { hasStructuredBaseline } from "./url-identity.js";
import {
  LEGACY_RULES_SNAPSHOT_UNAVAILABLE_REASON,
  MAX_STORED_RULES,
  MAX_STRING_LENGTH,
  buildValidationRulesSnapshotMetadata,
  clampString,
  redactText,
  resolveStoredRulesSnapshot,
  sanitizeValidationRulesSnapshot,
} from "./rules-snapshot.js";

export const MAX_STORED_CHANGES = 100;
export const MAX_STORED_ISSUES = 100;
export {
  LEGACY_RULES_SNAPSHOT_UNAVAILABLE_REASON,
  MAX_STORED_RULES,
  MAX_STRING_LENGTH,
  buildValidationRulesSnapshotMetadata,
  resolveStoredRulesSnapshot,
  sanitizeValidationRulesSnapshot,
};

const SENSITIVE_QUERY_PARAM_PATTERN = /^(token|access_token|id_token|refresh_token|api_?key|key|secret|password|passwd|auth|signature|sig|session|session_?id)$/i;

async function unwrap(queryOrPromise) {
  if (queryOrPromise && typeof queryOrPromise.lean === "function") {
    return queryOrPromise.lean();
  }
  return queryOrPromise;
}

/**
 * Strips URL userinfo credentials and redacts sensitive query parameter values
 * before storing requestUrl in immutable CheckRun evidence.
 */
export function sanitizeRequestUrl(rawUrl) {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) return "";
  const trimmed = rawUrl.trim();
  try {
    const parsed = new URL(trimmed);
    if (parsed.username || parsed.password) {
      parsed.username = "";
      parsed.password = "";
    }
    for (const key of [...new Set(parsed.searchParams.keys())]) {
      if (SENSITIVE_QUERY_PARAM_PATTERN.test(key)) {
        const count = parsed.searchParams.getAll(key).length;
        parsed.searchParams.delete(key);
        for (let i = 0; i < count; i += 1) {
          parsed.searchParams.append(key, "[REDACTED]");
        }
      }
    }
    return parsed.href.slice(0, 2048);
  } catch {
    return clampString(trimmed, 2048).value || "";
  }
}

export function sanitizeStructuralChanges(structuralResult) {
  if (!structuralResult || typeof structuralResult !== "object") {
    return { structuralChanges: null, structuralSummary: null, truncated: false };
  }
  const summary = structuralResult.summary
    ? {
        total: Number(structuralResult.summary.total ?? structuralResult.changes?.length ?? 0),
        added: Number(structuralResult.summary.added ?? 0),
        removed: Number(structuralResult.summary.removed ?? 0),
        typeChanged: Number(structuralResult.summary.typeChanged ?? 0),
        breaking: Number(structuralResult.summary.breaking ?? 0),
        nonBreaking: Number(structuralResult.summary.nonBreaking ?? 0),
        unchanged: Boolean(structuralResult.summary.unchanged),
      }
    : null;

  const rawChanges = Array.isArray(structuralResult.changes) ? structuralResult.changes : [];
  let truncated = rawChanges.length > MAX_STORED_CHANGES;
  const changes = rawChanges.slice(0, MAX_STORED_CHANGES).map((item) => {
    const path = typeof item?.path === "string" ? item.path : "";
    const msg = redactText(item?.message ?? "", path);
    if (msg.truncated) truncated = true;
    const out = {
      path,
      kind: typeof item?.kind === "string" ? item.kind : "changed",
      severity: typeof item?.severity === "string" ? item.severity : "non-breaking",
      message: msg.value,
    };
    if (item?.beforeType !== undefined) out.beforeType = String(item.beforeType);
    if (item?.afterType !== undefined) out.afterType = String(item.afterType);
    return out;
  });

  return {
    structuralSummary: summary,
    structuralChanges: {
      changes,
      summary,
      truncated,
      omittedCount: Math.max(0, rawChanges.length - changes.length),
    },
    truncated,
  };
}

export function sanitizeValidationIssues(validationResult) {
  if (!validationResult || typeof validationResult !== "object") {
    return { validationIssues: null, validationSummary: null, truncated: false };
  }
  const summary = validationResult.summary
    ? {
        total: Number(validationResult.summary.total ?? 0),
        passed: Number(validationResult.summary.passed ?? 0),
        failed: Number(validationResult.summary.failed ?? 0),
        errors: Number(validationResult.summary.errors ?? 0),
        warnings: Number(validationResult.summary.warnings ?? 0),
      }
    : null;
  const rawIssues = Array.isArray(validationResult.issues) ? validationResult.issues : [];
  let truncated = rawIssues.length > MAX_STORED_ISSUES;
  const issues = rawIssues.slice(0, MAX_STORED_ISSUES).map((issue) => {
    const path = typeof issue?.path === "string" ? issue.path : "";
    const expected = redactText(issue?.expected, path);
    const actual = redactText(issue?.actual, path);
    const explanation = redactText(issue?.explanation, path);
    if (expected.truncated || actual.truncated || explanation.truncated) truncated = true;
    return {
      severity: issue?.severity === "warning" ? "warning" : "error",
      path,
      rule: typeof issue?.rule === "string" ? issue.rule : "unknown",
      expected: expected.value,
      actual: actual.value,
      explanation: explanation.value,
    };
  });
  return { validationIssues: issues, validationSummary: summary, truncated };
}

export function deriveBaselineReference(contract, { usedBaseline = true } = {}) {
  if (!usedBaseline || !contract) {
    return {
      baselineVersionId: null,
      baselineVersion: null,
      baselineReferenceType: "none",
      baselineCapturedUrl: null,
    };
  }
  if (contract.activeBaselineVersionId && typeof contract.activeBaselineVersion === "number") {
    return {
      baselineVersionId: contract.activeBaselineVersionId,
      baselineVersion: contract.activeBaselineVersion,
      baselineReferenceType: "versioned",
      baselineCapturedUrl: sanitizeRequestUrl(contract.url),
    };
  }
  if (hasStructuredBaseline(contract.baseline)) {
    return {
      baselineVersionId: null,
      baselineVersion: null,
      baselineReferenceType: "legacy",
      baselineCapturedUrl: sanitizeRequestUrl(contract.url),
    };
  }
  return {
    baselineVersionId: null,
    baselineVersion: null,
    baselineReferenceType: "none",
    baselineCapturedUrl: null,
  };
}

/**
 * Deterministic overall outcome precedence for CheckRun evidence:
 *   archived -> skipped
 *   requestError -> error
 *   validation failed -> failed
 *   non-2xx HTTP status -> failed
 *   breaking structural change -> failed
 *   validation warning -> warning
 *   non-breaking structural change -> warning
 *   validation or structural passed -> passed
 *   otherwise -> skipped
 */
export function deriveCheckRunOutcome({
  endpointStatus = "active",
  requestError = null,
  httpStatus = null,
  structuralStatus = "not-run",
  structuralSummary = null,
  validationStatus = "not-run",
} = {}) {
  if (endpointStatus === "archived") return "skipped";
  if (requestError) return "error";
  if (validationStatus === "failed") return "failed";
  if (typeof httpStatus === "number" && (httpStatus < 200 || httpStatus >= 300)) return "failed";
  if ((structuralSummary?.breaking ?? 0) > 0) return "failed";
  if (validationStatus === "warning") return "warning";
  if (structuralStatus === "changed") return "warning";
  if (validationStatus === "passed" || structuralStatus === "passed") return "passed";
  return "skipped";
}

export function mapStructuralStatus(structuralResult, hasBaseline) {
  if (!hasBaseline || !structuralResult) return "skipped";
  if (Array.isArray(structuralResult.changes) && structuralResult.changes.length > 0) {
    return "changed";
  }
  return "passed";
}

export function serializeCheckRun(doc) {
  return {
    id: String(doc._id),
    endpointId: String(doc.endpointId),
    endpointName: doc.endpointName || "",
    source: doc.source,
    operation: doc.operation,
    suiteId: doc.suiteId ?? null,
    suiteRunId: doc.suiteRunId ?? null,
    responseCorrelationId: doc.responseCorrelationId ?? null,
    executedAt: doc.executedAt,
    method: doc.method || "GET",
    requestUrl: doc.requestUrl,
    httpStatus: doc.httpStatus ?? null,
    contentType: doc.contentType ?? null,
    responseTimeMs: doc.responseTimeMs ?? null,
    bodyKind: doc.bodyKind ?? null,
    responseSizeBytes: doc.responseSizeBytes ?? null,
    baselineVersionId: doc.baselineVersionId ? String(doc.baselineVersionId) : null,
    baselineVersion: typeof doc.baselineVersion === "number" ? doc.baselineVersion : null,
    baselineReferenceType: doc.baselineReferenceType || "none",
    baselineCapturedUrl: doc.baselineCapturedUrl ?? null,
    structuralStatus: doc.structuralStatus || "not-run",
    structuralChanges: doc.structuralChanges ?? null,
    structuralSummary: doc.structuralSummary ?? null,
    structuralSkipReason: doc.structuralSkipReason ?? null,
    validationStatus: doc.validationStatus || "not-run",
    validationConfigured: typeof doc.validationConfigured === "boolean" ? doc.validationConfigured : null,
    validationRulesSnapshot: doc.validationRulesSnapshot ?? null,
    validationRulesRedacted: Boolean(doc.validationRulesRedacted),
    validationIssues: doc.validationIssues ?? null,
    validationSummary: doc.validationSummary ?? null,
    validationSkipReason: doc.validationSkipReason ?? null,
    outcome: doc.outcome,
    reason: doc.reason ?? null,
    requestError: doc.requestError ?? null,
    truncated: Boolean(doc.truncated),
    createdAt: doc.createdAt ?? doc.executedAt,
  };
}

export async function recordCheckRun({ checkRunModel, data }) {
  try {
    const doc = await checkRunModel.create(data);
    return { doc, duplicate: false };
  } catch (err) {
    if (err?.code === 11000 && data.source === "test-suite" && data.suiteRunId && data.endpointId) {
      const existing = await unwrap(
        checkRunModel.findOne({
          source: "test-suite",
          suiteRunId: String(data.suiteRunId),
          endpointId: data.endpointId,
        }),
      );
      if (existing) return { doc: existing, duplicate: true };
    }
    throw err;
  }
}

export async function persistSuiteCheckRuns({
  checkRunModel,
  suiteId,
  suiteRunId,
  results = [],
  contractsById = new Map(),
  executedAt = new Date(),
}) {
  let createdCount = 0;
  let existingCount = 0;
  let skippedInvalidCount = 0;
  const checkRunIdsByEndpointId = {};
  const errors = [];

  for (const r of Array.isArray(results) ? results : []) {
    const rawId = String(r?.contractId ?? "");
    if (!mongoose.isValidObjectId(rawId)) {
      skippedInvalidCount += 1;
      continue;
    }

    const contract = contractsById.get(rawId) || null;
    const isArchived = r.endpointStatus === "archived" || contract?.status === "archived";

    // Prefer execution-time snapshot attached on contract map; fall back to
    // stored SuiteRun result metadata during idempotent retry (never refetch live Contract).
    const baselineRef = contract
      ? deriveBaselineReference(contract, { usedBaseline: Boolean(r.hasBaseline) })
      : {
          baselineVersionId: r.baselineVersionId || null,
          baselineVersion: typeof r.baselineVersion === "number" ? r.baselineVersion : null,
          baselineReferenceType: r.baselineReferenceType || (r.hasBaseline ? "legacy" : "none"),
          baselineCapturedUrl: r.hasBaseline ? sanitizeRequestUrl(r.url || "") : null,
        };

    // Always read validation rules from the stored SuiteRun result snapshot.
    // Never substitute live Contract.validationRules during initial persistence or retry.
    const rulesInfo = resolveStoredRulesSnapshot(r);
    const structInfo = sanitizeStructuralChanges(r.structuralChanges);
    const valInfo = sanitizeValidationIssues(r.validationResult);

    const structuralStatus = isArchived
      ? "skipped"
      : r.structuralStatus === "skipped" || !r.hasBaseline
        ? "skipped"
        : mapStructuralStatus(r.structuralChanges, Boolean(r.hasBaseline));

    const validationStatus = isArchived
      ? "skipped"
      : (r.validationStatus || "skipped");

    const validationConfigured = r.hasValidationRules === true
      ? true
      : r.hasValidationRules === false
        ? false
        : null;

    const outcome = deriveCheckRunOutcome({
      endpointStatus: isArchived ? "archived" : "active",
      requestError: r.requestError || null,
      httpStatus: r.httpStatus ?? null,
      structuralStatus,
      structuralSummary: structInfo.structuralSummary,
      validationStatus,
    });

    const data = {
      endpointId: rawId,
      endpointName: r.contractName || contract?.name || "",
      source: "test-suite",
      operation: "suite-endpoint",
      suiteId: suiteId ? String(suiteId) : null,
      suiteRunId: suiteRunId ? String(suiteRunId) : null,
      responseCorrelationId: null,
      executedAt: r.finishedAt ? new Date(r.finishedAt) : executedAt,
      method: contract?.method || r.method || "GET",
      requestUrl: sanitizeRequestUrl(r.url || contract?.url || ""),
      httpStatus: r.httpStatus ?? null,
      contentType: r.contentType ? String(r.contentType).slice(0, 256) : null,
      responseTimeMs: typeof r.responseTimeMs === "number" ? r.responseTimeMs : null,
      bodyKind: r.bodyKind ?? (r.isJson ? "structured-json" : null),
      responseSizeBytes: typeof r.responseSizeBytes === "number" ? r.responseSizeBytes : null,
      ...baselineRef,
      structuralStatus,
      structuralChanges: structInfo.structuralChanges,
      structuralSummary: structInfo.structuralSummary,
      structuralSkipReason: r.structuralSkipReason || null,
      validationStatus,
      validationConfigured,
      validationRulesSnapshot: rulesInfo.rules,
      validationRulesRedacted: rulesInfo.redacted,
      validationIssues: valInfo.validationIssues,
      validationSummary: valInfo.validationSummary,
      validationSkipReason: !isArchived && validationConfigured === false
        ? "No validation rules are configured for this endpoint."
        : null,
      outcome,
      reason: r.skipReason || r.structuralSkipReason || (rulesInfo.unavailable ? rulesInfo.unavailableReason : null),
      requestError: r.requestError ? clampString(r.requestError, 500).value : null,
      truncated: Boolean(rulesInfo.truncated || structInfo.truncated || valInfo.truncated),
    };

    try {
      const { doc, duplicate } = await recordCheckRun({ checkRunModel, data });
      checkRunIdsByEndpointId[rawId] = String(doc._id);
      if (duplicate) existingCount += 1;
      else createdCount += 1;
    } catch (err) {
      errors.push({ endpointId: rawId, error: err?.message || "CheckRun persistence failed." });
    }
  }

  return {
    createdCount,
    existingCount,
    skippedInvalidCount,
    errorCount: errors.length,
    errors,
    checkRunIdsByEndpointId,
    retryAvailable: errors.length > 0,
  };
}
