/**
 * rules-snapshot.js
 * -----------------
 * Pure validation-rules redaction, bounding, and snapshot resolution helpers
 * shared between suite-runner.js and check-run-service.js.
 * No Mongoose, Express, network, or DB dependencies.
 */

export const MAX_STORED_RULES = 200;
export const MAX_STRING_LENGTH = 200;
export const MAX_ALLOWED_VALUES = 20;

export const LEGACY_RULES_SNAPSHOT_UNAVAILABLE_REASON =
  "Original validation rules snapshot is unavailable because this SuiteRun predates Stage 0C.4.1.";

const SENSITIVE_KEY_PATTERN = /(password|passwd|secret|token|api[-_]?key|apikey|authorization|auth|cookie|set[-_]?cookie|credential|private[-_]?key|session[-_]?id|jwt|bearer|ssn|credit[-_]?card)/i;
const SENSITIVE_VALUE_PATTERN = /(bearer\s+[A-Za-z0-9._~+/=-]{8,}|basic\s+[A-Za-z0-9+/=]{8,}|eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}|sk_[A-Za-z0-9]{10,}|pk_[A-Za-z0-9]{10,})/i;

export function clampString(value, maxLen = MAX_STRING_LENGTH) {
  if (value === null || value === undefined) return { value: null, truncated: false };
  const text = String(value);
  if (text.length <= maxLen) return { value: text, truncated: false };
  return { value: text.slice(0, maxLen) + "…", truncated: true };
}

export function isSensitivePath(path) {
  if (typeof path !== "string" || !path) return false;
  return path
    .split(/[.\[\]]+/)
    .filter(Boolean)
    .some((segment) => SENSITIVE_KEY_PATTERN.test(segment));
}

export function redactText(value, pathHint = "") {
  if (value === null || value === undefined) return { value: null, redacted: false, truncated: false };
  if (isSensitivePath(pathHint)) return { value: "[REDACTED]", redacted: true, truncated: false };
  const raw = typeof value === "string" ? value : (() => {
    try { return JSON.stringify(value); } catch { return String(value); }
  })();
  if (SENSITIVE_VALUE_PATTERN.test(raw)) {
    return { value: "[REDACTED]", redacted: true, truncated: false };
  }
  const clamped = clampString(raw, MAX_STRING_LENGTH);
  return { value: clamped.value, redacted: false, truncated: clamped.truncated };
}

export function isValidationRulesAbsent(rawRules) {
  return (
    rawRules === null ||
    rawRules === undefined ||
    (Array.isArray(rawRules) && rawRules.length === 0)
  );
}

/**
 * Deep-clones validation rules used at execution time, redacting literal
 * values when the path or value looks sensitive and bounding counts/strings.
 */
export function sanitizeValidationRulesSnapshot(rawRules) {
  if (isValidationRulesAbsent(rawRules)) {
    return { rules: null, redacted: false, truncated: false, omittedCount: 0 };
  }
  if (!Array.isArray(rawRules)) {
    const info = redactText(String(rawRules));
    return {
      rules: { malformedType: typeof rawRules, value: info.value },
      redacted: info.redacted,
      truncated: info.truncated,
      omittedCount: 0,
    };
  }

  let redacted = false;
  const omittedCount = Math.max(0, rawRules.length - MAX_STORED_RULES);
  let truncated = omittedCount > 0;
  const slice = rawRules.slice(0, MAX_STORED_RULES).map((rule) => {
    if (!rule || typeof rule !== "object" || Array.isArray(rule)) {
      return rule === null ? null : typeof rule;
    }
    const rawPath = typeof rule.path === "string" ? rule.path : rule.path ?? null;
    const clampedPath = typeof rawPath === "string" ? clampString(rawPath, MAX_STRING_LENGTH) : { value: rawPath, truncated: false };
    if (clampedPath.truncated) truncated = true;
    const sensitive = isSensitivePath(typeof rawPath === "string" ? rawPath : "");

    const rawType = rule.type ?? null;
    const clampedType = typeof rawType === "string" ? clampString(rawType, MAX_STRING_LENGTH) : { value: rawType, truncated: false };
    if (clampedType.truncated) truncated = true;

    const rawAdditional = rule.additionalFields ?? undefined;
    const clampedAdditional = typeof rawAdditional === "string" ? clampString(rawAdditional, MAX_STRING_LENGTH) : { value: rawAdditional, truncated: false };
    if (clampedAdditional.truncated) truncated = true;

    let items = null;
    if (rule.items && typeof rule.items === "object") {
      const rawItemType = rule.items.type ?? null;
      const clampedItemType = typeof rawItemType === "string" ? clampString(rawItemType, MAX_STRING_LENGTH) : { value: rawItemType, truncated: false };
      if (clampedItemType.truncated) truncated = true;
      items = { type: clampedItemType.value };
    }

    let allowedValues = null;
    if (Array.isArray(rule.allowedValues)) {
      if (sensitive) {
        redacted = true;
        allowedValues = ["[REDACTED]"];
      } else {
        allowedValues = rule.allowedValues.slice(0, MAX_ALLOWED_VALUES).map((entry) => {
          const checked = redactText(entry, "");
          if (checked.redacted) redacted = true;
          if (checked.truncated) truncated = true;
          if (checked.redacted) return "[REDACTED]";
          if (checked.truncated) return checked.value;
          return structuredClone(entry);
        });
        if (rule.allowedValues.length > MAX_ALLOWED_VALUES) truncated = true;
      }
    }
    return {
      path: clampedPath.value,
      type: clampedType.value,
      required: typeof rule.required === "boolean" ? rule.required : undefined,
      additionalFields: clampedAdditional.value,
      items,
      allowedValues,
      ...(Array.isArray(rule.allowedValues) ? { allowedValuesCount: rule.allowedValues.length } : {}),
    };
  });

  return { rules: slice, redacted, truncated, omittedCount };
}

/**
 * Produces durable metadata stored on each SuiteRun.results[] entry so
 * initial CheckRun persistence and idempotent retries share the exact same
 * pre-execution snapshot without reading current Contract.validationRules.
 */
export function buildValidationRulesSnapshotMetadata(rawRules) {
  if (isValidationRulesAbsent(rawRules)) {
    return {
      validationRulesSnapshotState: "none",
      validationRulesSnapshot: null,
      validationRulesRedacted: false,
      validationRulesTruncated: false,
      validationRulesOmittedCount: 0,
    };
  }
  const info = sanitizeValidationRulesSnapshot(rawRules);
  return {
    validationRulesSnapshotState: "captured",
    validationRulesSnapshot: info.rules,
    validationRulesRedacted: info.redacted,
    validationRulesTruncated: info.truncated,
    validationRulesOmittedCount: info.omittedCount,
  };
}

/**
 * Resolves the rules snapshot strictly from a stored SuiteRun.results[] entry.
 * Never falls back to current Contract.validationRules.
 */
export function resolveStoredRulesSnapshot(result = {}) {
  const state = result?.validationRulesSnapshotState;
  if (state === "none") {
    return {
      state: "none",
      rules: null,
      redacted: false,
      truncated: false,
      omittedCount: 0,
      unavailable: false,
      unavailableReason: null,
    };
  }
  if (
    state === "captured" &&
    Object.hasOwn(result, "validationRulesSnapshot") &&
    result.validationRulesSnapshot !== undefined
  ) {
    return {
      state: "captured",
      rules: result.validationRulesSnapshot,
      redacted: Boolean(result.validationRulesRedacted),
      truncated: Boolean(result.validationRulesTruncated),
      omittedCount:
        typeof result.validationRulesOmittedCount === "number" &&
        Number.isFinite(result.validationRulesOmittedCount) &&
        result.validationRulesOmittedCount > 0
          ? result.validationRulesOmittedCount
          : 0,
      unavailable: false,
      unavailableReason: null,
    };
  }
  if (state !== "unavailable" && result?.hasValidationRules === false) {
    return {
      state: "none",
      rules: null,
      redacted: false,
      truncated: false,
      omittedCount: 0,
      unavailable: false,
      unavailableReason: null,
    };
  }
  const reason =
    typeof result?.validationRulesSnapshotError === "string" &&
    result.validationRulesSnapshotError.trim()
      ? result.validationRulesSnapshotError.trim()
      : LEGACY_RULES_SNAPSHOT_UNAVAILABLE_REASON;
  return {
    state: "unavailable",
    rules: { unavailable: true, reason },
    redacted: false,
    truncated: false,
    omittedCount: 0,
    unavailable: true,
    unavailableReason: reason,
  };
}
