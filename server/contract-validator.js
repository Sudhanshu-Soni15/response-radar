/**
 * contract-validator.js
 * ---------------------
 * Pure validation logic for ResponseRadar API contracts.
 * No side-effects, no network, no DB calls.
 */

// ── helpers ──────────────────────────────────────────────────────────────────

export function jsonType(value) {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  return typeof value;
}

function displayValue(v) {
  if (v === undefined) return "undefined";
  if (v === null) return "null";
  const s = JSON.stringify(v);
  return s.length > 60 ? s.slice(0, 57) + "\u2026" : s;
}

function childPath(parent, key) {
  if (!parent) return String(key);
  return `${parent}.${key}`;
}

function expandRulePaths(response, path) {
  if (!path || path === "response") return [path || "response"];
  const tokens = path.replace(/\[(\d+)\]/g, ".$1").split(".");
  const results = [];
  const rootArrayPath = Array.isArray(response) && tokens[0] === "response";
  function visit(cursor, index, resolved) {
    if (index === tokens.length) { results.push(resolved); return; }
    const token = tokens[index];
    if (Array.isArray(cursor) && /^\d+$/.test(token) && Number(token) === 0) {
      for (let i = 0; i < cursor.length; i++) visit(cursor[i], index + 1, `${resolved}[${i}]`);
      return;
    }
    const next = cursor == null ? undefined : cursor[token];
    const nextPath = /^\d+$/.test(token) ? `${resolved}[${token}]` : (resolved ? `${resolved}.${token}` : token);
    visit(next, index + 1, nextPath);
  }
  visit(response, rootArrayPath ? 1 : 0, rootArrayPath ? "response" : "");
  return results;
}

// ── schema generation ─────────────────────────────────────────────────────────

/**
 * Recursively infer a validation schema from a sample JSON value.
 * Returns an array of field rule descriptors.
 *
 * Each rule: { path, type, required, allowedValues, additionalFields, items }
 */
export function generateSchema(value, path = "") {
  const t = jsonType(value);
  const rules = [];

  if (t === "object" && value !== null) {
    if (path) {
      rules.push({ path, type: "object", required: false, allowedValues: null, additionalFields: "warn", items: null });
    }
    for (const [key, child] of Object.entries(value)) {
      rules.push(...generateSchema(child, childPath(path, key)));
    }
    return rules;
  }

  if (t === "array") {
    const itemType = inferArrayItemType(value);
    rules.push({ path: path || "response", type: "array", required: false, allowedValues: null, additionalFields: "allow", items: itemType });
    const itemPath = (path || "response") + "[0]";
    if (value.length > 0) {
      const keys = new Set();
      for (const item of value) if (item && typeof item === "object" && !Array.isArray(item)) {
        for (const key of Object.keys(item)) keys.add(key);
      }
      for (const key of keys) {
        const present = value.filter((item) => item && typeof item === "object" && !Array.isArray(item) && Object.hasOwn(item, key));
        const sample = present[0][key];
        const fieldRules = generateSchema(sample, childPath(itemPath, key));
        for (const fieldRule of fieldRules) fieldRule.required = present.length === value.length;
        rules.push(...fieldRules);
      }
    }
    return rules;
  }

  rules.push({ path: path || "response", type: t, required: false, allowedValues: null, additionalFields: "allow", items: null });
  return rules;
}

/** Infer common type of array items. Returns { type } or null. */
export function inferArrayItemType(arr) {
  if (!Array.isArray(arr) || arr.length === 0) return null;
  const types = [...new Set(arr.map(jsonType))];
  if (types.length === 1) return { type: types[0] };
  return null;
}

// ── path resolution ───────────────────────────────────────────────────────────

/**
 * Resolve a dotted/bracketed path in a parsed JSON object.
 * "user.id"       -> obj.user.id
 * "items[0].name" -> obj.items[0].name
 */
export function getAtPath(obj, path) {
  if (!path || path === "response") return obj;
  const tokens = path.replace(/\[(\d+)\]/g, ".$1").split(".");
  if (Array.isArray(obj) && tokens[0] === "response") tokens.shift();
  let cursor = obj;
  for (const token of tokens) {
    if (cursor === null || cursor === undefined) return undefined;
    if (typeof cursor !== "object") return undefined;
    cursor = cursor[token];
  }
  return cursor;
}

// ── validation ────────────────────────────────────────────────────────────────

/**
 * Validate a parsed JSON response against an array of field schemas.
 *
 * @param {*}        response - Parsed JSON
 * @param {Object[]} rules    - Schema rules (may be empty/missing)
 * @returns {{ passed, issues, summary }}
 */
export function validateResponse(response, rules) {
  if (!Array.isArray(rules) || rules.length === 0) {
    return { passed: true, issues: [], summary: { total: 0, passed: 0, failed: 0, errors: 0, warnings: 0 } };
  }

  if (response === undefined || (response === null && !rules.some((rule) =>
    rule && rule.path === "response" && (rule.type === "null" || rule.type === "any")))) {
    return {
      passed: false,
      issues: [{ severity: "error", path: "response", rule: "not_null", expected: "non-null JSON value", actual: String(response), explanation: "Response is null or empty. No rules can be evaluated." }],
      summary: { total: 1, passed: 0, failed: 1, errors: 1, warnings: 0 },
    };
  }

  const issues = [];

  for (const rule of rules) {
    if (!rule || typeof rule.path !== "string") continue;
    const paths = expandRulePaths(response, rule.path);
    for (const resolvedPath of paths) {
    const value = getAtPath(response, resolvedPath);

    // ── required / presence ──────────────────────────────────────────────────
    if (value === undefined) {
      if (rule.required) {
        issues.push({
          severity: "error", path: resolvedPath, rule: "required",
          expected: `present (type: ${rule.type})`, actual: "missing",
          explanation: `The required field "${resolvedPath}" is missing from the response.`,
        });
      }
      continue;
    }

    // ── type check ────────────────────────────────────────────────────────────
    if (rule.type && rule.type !== "any") {
      const actualType = jsonType(value);
      if (actualType !== rule.type) {
        issues.push({
          severity: "error", path: resolvedPath, rule: "type",
          expected: rule.type, actual: actualType,
          explanation: `Expected "${resolvedPath}" to be ${rule.type}, but received ${actualType} (${displayValue(value)}).`,
        });
      }
    }

    // ── allowed values ────────────────────────────────────────────────────────
    if (Array.isArray(rule.allowedValues) && rule.allowedValues.length > 0) {
      const match = rule.allowedValues.some((v) => {
        try { return JSON.stringify(v) === JSON.stringify(value); } catch { return v === value; }
      });
      if (!match) {
        issues.push({
          severity: "error", path: resolvedPath, rule: "allowed_values",
          expected: `one of: ${rule.allowedValues.map(displayValue).join(", ")}`,
          actual: displayValue(value),
          explanation: `The value at "${resolvedPath}" is not in the list of allowed values.`,
        });
      }
    }

    // ── additional fields (objects) ───────────────────────────────────────────
    if (rule.type === "object" && rule.additionalFields !== "allow" && jsonType(value) === "object" && value !== null) {
      const templatePath = resolvedPath.replace(/\[\d+\]/g, "[0]");
      const prefix = templatePath ? templatePath + "." : "";
      const knownChildren = new Set(
        rules
          .filter((r) => r.path.startsWith(prefix) && !r.path.slice(prefix.length).includes("."))
          .map((r) => r.path.slice(prefix.length)),
      );
      for (const key of Object.keys(value)) {
        if (!knownChildren.has(key)) {
          issues.push({
            severity: rule.additionalFields === "error" ? "error" : "warning",
          path: childPath(resolvedPath, key), rule: "additional_field",
            expected: "not present", actual: displayValue(value[key]),
            explanation: `Unexpected field "${key}" found in "${resolvedPath}". Policy: ${rule.additionalFields}.`,
          });
        }
      }
    }

    // ── array item type ───────────────────────────────────────────────────────
    if (rule.type === "array" && rule.items && rule.items.type && Array.isArray(value)) {
      for (let i = 0; i < value.length; i++) {
        const itemActual = jsonType(value[i]);
        if (itemActual !== rule.items.type) {
          issues.push({
            severity: "error", path: `${resolvedPath}[${i}]`, rule: "array_item_type",
            expected: rule.items.type, actual: itemActual,
            explanation: `Item at index ${i} in "${resolvedPath}" should be ${rule.items.type}, but is ${itemActual}.`,
          });
        }
      }
    }
    }
  }

  const failed = new Set(issues.filter((i) => i.severity === "error").map((i) => {
    const normalizedIssuePath = i.path.replace(/\[\d+\]/g, "[0]");
    if (i.rule === "array_item_type") {
      const arrayPath = i.path.replace(/\[\d+\]$/, "").replace(/\[\d+\]/g, "[0]");
      return rules.find((rule) => rule?.path === arrayPath)?.path || i.path;
    }
    const exactRule = rules.find((rule) => rule?.path === normalizedIssuePath);
    if (exactRule) return exactRule.path;
    if (i.rule === "additional_field") {
      const parentPath = normalizedIssuePath.slice(0, normalizedIssuePath.lastIndexOf("."));
      return rules.find((rule) => rule?.path === parentPath)?.path || i.path;
    }
    return i.path;
  })).size;
  const warnings = issues.filter((i) => i.severity === "warning").length;
  const errors = issues.filter((i) => i.severity === "error").length;
  const total = rules.filter((rule) => rule && typeof rule.path === "string").length;

  return {
    passed: failed === 0,
    issues,
    summary: { total, passed: Math.max(0, total - failed), failed, errors, warnings },
  };
}
