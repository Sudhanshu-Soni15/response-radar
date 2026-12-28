/**
 * suite-runner.js
 * ---------------
 * Executes a list of API contracts sequentially (bounded concurrency = 1
 * to keep memory and connection use predictable for a student project).
 *
 * Imported by server.js only. No direct Mongoose or Express dependencies.
 *
 * Status precedence for a single endpoint result (highest wins):
 *   failed > warning > passed > skipped
 *
 * "skipped" means the contract could not be found or had no URL.
 * "failed"  means request error OR breaking structural change OR contract
 *            validation error.
 * "warning" means non-breaking structural changes OR validation warnings
 *            (but no errors).
 * "passed"  means request succeeded, no breaking changes, no validation
 *            errors, and at least one check was possible.
 */

import { compareResponses } from "./comparison.js";
import { validateResponse, validateRules } from "./contract-validator.js";
import { buildValidationRulesSnapshotMetadata } from "./rules-snapshot.js";
import { hasStructuredBaseline } from "./url-identity.js";

const CONCURRENCY = 1;

function attachValidationRulesSnapshot(result, rawRules) {
  try {
    Object.assign(result, buildValidationRulesSnapshotMetadata(rawRules));
  } catch (err) {
    result.validationRulesSnapshotState = "unavailable";
    result.validationRulesSnapshot = null;
    result.validationRulesRedacted = false;
    result.validationRulesTruncated = false;
    result.validationRulesOmittedCount = 0;
    result.validationRulesSnapshotError = `Validation rules snapshot could not be captured: ${err?.message || "unknown error"}`;
  }
}

/**
 * Run one endpoint and return an EndpointResult.
 *
 * @param {Object}   contract         - Serialised contract record from DB
 * @param {Function} performRequest   - The live-request executor (injectable)
 * @returns {Object}                  - EndpointResult
 */
async function runEndpoint(contract, performRequest) {
  const startedAt = new Date().toISOString();
  const t0 = Date.now();

  // ── Base result scaffold ──────────────────────────────────────────────────
  const result = {
    contractId: String(contract.id ?? contract._id ?? ""),
    contractName: contract.name,
    url: contract.url,
    method: contract.method || "GET",
    durationMs: null,
    status: "skipped",          // will be overwritten
    requestStatus: "skipped",
    httpStatus: null,
    httpStatusText: null,
    responseTimeMs: null,
    responseSizeBytes: null,
    bodyKind: null,
    contentType: null,
    isJson: false,
    requestError: null,
    // Structural comparison
    hasBaseline: false,
    baselineVersionId: contract.baselineVersionId ? String(contract.baselineVersionId) : null,
    baselineVersion: typeof contract.baselineVersion === "number" ? contract.baselineVersion : null,
    baselineReferenceType: contract.baselineReferenceType || "none",
    structuralChanges: null,    // { changes[], summary }
    structuralStatus: "skipped",
    // Contract validation
    hasValidationRules: false,
    validationResult: null,     // { passed, issues[], summary }
    validationStatus: "skipped",
    startedAt,
    finishedAt: null,
  };
  const preExecutionRules = contract.validationRules;
  attachValidationRulesSnapshot(result, preExecutionRules);

  if (!contract.url) {
    result.requestError = contract.missingReason || "Contract has no URL.";
    result.finishedAt = new Date().toISOString();
    result.durationMs = Date.now() - t0;
    return result;
  }

  if (contract.status === "archived") {
    result.hasBaseline = hasStructuredBaseline(contract.baseline);
    result.hasValidationRules = !(
      preExecutionRules === null ||
      preExecutionRules === undefined ||
      (Array.isArray(preExecutionRules) && preExecutionRules.length === 0)
    );
    result.endpointStatus = "archived";
    result.skipReason = "Endpoint is archived.";
    result.finishedAt = new Date().toISOString();
    result.durationMs = Date.now() - t0;
    return result;
  }

  // ── Execute request ───────────────────────────────────────────────────────
  let rawResp;
  try {
    rawResp = await performRequest(contract.url);
  } catch (err) {
    result.responseTimeMs = Date.now() - t0;
    result.requestError = err.message || "Request failed.";
    result.status = "failed";
    result.requestStatus = "failed";
    result.finishedAt = new Date().toISOString();
    result.durationMs = Date.now() - t0;
    return result;
  }

  result.responseTimeMs = Date.now() - t0;
  if (!rawResp || typeof rawResp.status !== "number") {
    result.requestStatus = "failed";
    result.status = "failed";
    result.requestError = "Request returned invalid response metadata.";
    result.finishedAt = new Date().toISOString();
    result.durationMs = Date.now() - t0;
    return result;
  }
  result.httpStatus = rawResp.status;
  result.httpStatusText = rawResp.statusText;
  result.contentType = rawResp.contentType || null;
  result.responseSizeBytes = typeof rawResp.size === "number" && Number.isFinite(rawResp.size)
    ? rawResp.size
    : (typeof rawResp.body === "string" ? Buffer.byteLength(rawResp.body, "utf8") : null);

  // ── Parse JSON ────────────────────────────────────────────────────────────
  let parsed = null;
  try {
    parsed = JSON.parse(rawResp.body);
    result.isJson = true;
    result.bodyKind = parsed !== null && typeof parsed === "object"
      ? "structured-json"
      : "json-primitive";
  } catch {
    result.isJson = false;
    const rawText = typeof rawResp.body === "string" ? rawResp.body : "";
    const declaresJson = /json/i.test(result.contentType || "");
    result.bodyKind = rawText.trim().length === 0
      ? "empty"
      : declaresJson
        ? "malformed-json"
        : "non-json";
  }

  // ── HTTP error check ──────────────────────────────────────────────────────
  const httpFailed = rawResp.status < 200 || rawResp.status >= 300;
  result.requestStatus = httpFailed ? "failed" : "passed";

  // ── Structural comparison ─────────────────────────────────────────────────
  const hasBaseline = hasStructuredBaseline(contract.baseline);
  result.hasBaseline = hasBaseline;

  if (!hasBaseline) {
    result.structuralStatus = "skipped";
    result.structuralSkipReason = "No approved baseline exists for this endpoint.";
  } else if (result.isJson) {
    try {
      const cmp = compareResponses(contract.baseline, parsed, preExecutionRules);
      result.structuralChanges = cmp;
      if (cmp.summary.breaking > 0) {
        result.structuralStatus = "failed";
      } else if (cmp.changes.length > 0) {
        result.structuralStatus = "warning";
      } else {
        result.structuralStatus = "passed";
      }
    } catch (err) {
      result.structuralStatus = "skipped";
      result.requestError = (result.requestError ? result.requestError + " " : "") +
        `Structural comparison failed: ${err.message}`;
    }
  } else {
    result.structuralStatus = "skipped";
  }

  // ── Contract validation ───────────────────────────────────────────────────
  // Three cases for validationRules:
  //   • null / undefined / []  → no rules configured, skip validation entirely
  //   • non-null, non-array    → stored as wrong type (string, object…) → failed
  //   • non-empty array        → validate rule shapes, then run validateResponse
  const rawRules = preExecutionRules;
  const rulesAbsent = rawRules === null || rawRules === undefined ||
    (Array.isArray(rawRules) && rawRules.length === 0);
  const hasRules = !rulesAbsent;
  result.hasValidationRules = hasRules;

  if (hasRules && result.isJson) {
    // ── Pre-flight: reject stored rules that are structurally malformed ───────
    // validateResponse() silently skips rules with no path string, which would
    // allow an endpoint with only malformed rules to report passed: true.
    // We surface those problems explicitly before calling the validator.
    const rulesCheck = validateRules(rawRules);
    if (!rulesCheck.valid) {
      result.validationStatus = "failed";
      result.validationResult = {
        passed: false,
        issues: rulesCheck.errors.map((msg) => ({
          severity: "error",
          path: "response",
          rule: "malformed_rule",
          expected: "a valid rule object",
          actual: msg,
          explanation: msg,
        })),
        summary: {
          total: Array.isArray(rawRules) ? rawRules.length : 0,
          passed: 0,
          failed: Array.isArray(rawRules) ? rawRules.length : 0,
          errors: rulesCheck.errors.length,
          warnings: 0,
        },
      };
    } else {
      try {
        const val = validateResponse(parsed, preExecutionRules);
        result.validationResult = val;
        if (!val.passed) {
          result.validationStatus = "failed";
        } else if (val.summary.warnings > 0) {
          result.validationStatus = "warning";
        } else {
          result.validationStatus = "passed";
        }
      } catch (err) {
        result.validationStatus = "failed";
        result.validationResult = {
          passed: false,
          issues: [{
            severity: "error",
            path: "response",
            rule: "execution_error",
            expected: "validation to execute without error",
            actual: err?.message || "unknown error",
            explanation: `Contract validation could not execute: ${err?.message || "unknown error"}`,
          }],
          summary: { total: 0, passed: 0, failed: 0, errors: 1, warnings: 0 },
        };
      }
    }
  } else if (hasRules && !result.isJson) {
    result.validationStatus = "skipped";
  }

  // ── Derive overall endpoint status ─────────────────────────────────────────
  // Precedence: failed > warning > passed > skipped
  const statuses = [
    result.requestStatus === "failed" ? "failed" : null,
    result.structuralStatus,
    result.validationStatus,
  ].filter(Boolean);

  if (statuses.includes("failed")) {
    result.status = "failed";
  } else if (statuses.includes("warning")) {
    result.status = "warning";
  } else if (statuses.includes("passed")) {
    result.status = "passed";
  } else {
    // All checks were skipped — request succeeded, nothing to validate
    result.status = "skipped";
  }

  result.finishedAt = new Date().toISOString();
  result.durationMs = Date.now() - t0;
  return result;
}

/**
 * Execute all contracts in a suite sequentially.
 *
 * @param {Object[]} contracts       - Array of contract objects (from DB)
 * @param {Function} performRequest  - live-request executor
 * @param {Function} [onProgress]    - called after each endpoint with (index, result)
 * @returns {{ results, summary, durationMs, overallStatus }}
 */
export async function runSuite(contracts, performRequest, onProgress = null) {
  const t0 = Date.now();
  const results = [];
  const uniqueContracts = [];
  const seenIds = new Set();
  for (const contract of Array.isArray(contracts) ? contracts : []) {
    const id = String(contract?.id ?? contract?._id ?? "");
    if (id && seenIds.has(id)) continue;
    if (id) seenIds.add(id);
    uniqueContracts.push(contract || { id: "", name: "Invalid contract", missingReason: "Invalid contract reference." });
  }

  for (let i = 0; i < uniqueContracts.length; i++) {
    let r;
    const endpointStartedMs = Date.now();
    const endpointStartedAt = new Date(endpointStartedMs).toISOString();
    try {
      r = await runEndpoint(uniqueContracts[i], performRequest);
    } catch (error) {
      const contract = uniqueContracts[i];
      const now = new Date().toISOString();
      r = {
        contractId: String(contract?.id ?? contract?._id ?? ""),
        contractName: contract?.name || "Invalid contract", url: contract?.url || null,
        status: "failed", requestStatus: "failed",
        requestError: error?.message || "Endpoint execution failed.",
        httpStatus: null, httpStatusText: null, responseTimeMs: null, durationMs: Date.now() - endpointStartedMs,
        contentType: null, isJson: false, hasBaseline: false, structuralChanges: null,
        structuralStatus: "skipped", hasValidationRules: false, validationResult: null,
        validationStatus: "skipped", startedAt: endpointStartedAt, finishedAt: now,
      };
      attachValidationRulesSnapshot(r, contract?.validationRules);
    }
    results.push(r);
    if (typeof onProgress === "function") {
      try { onProgress(i, r); } catch { /* progress reporting must not interrupt execution */ }
    }
  }

  const durationMs = Date.now() - t0;

  const summary = {
    total: results.length,
    passed: results.filter((r) => r.status === "passed").length,
    failed: results.filter((r) => r.status === "failed").length,
    warning: results.filter((r) => r.status === "warning").length,
    skipped: results.filter((r) => r.status === "skipped").length,
  };

  let overallStatus = summary.total === 0 ? "skipped" : "passed";
  if (summary.failed > 0) overallStatus = "failed";
  else if (summary.warning > 0) overallStatus = "warning";
  else if (summary.passed === 0) overallStatus = "skipped";

  return { results, summary, durationMs, overallStatus };
}
