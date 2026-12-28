/**
 * contract-validator.test.js
 * --------------------------
 * Tests for the pure contract validation engine.
 * No network, no database, no external dependencies.
 */

import assert from "node:assert/strict";
import test from "node:test";

import {
  generateSchema,
  inferArrayItemType,
  getAtPath,
  validateResponse,
  jsonType,
  validateRules,
} from "./contract-validator.js";

// ── jsonType ─────────────────────────────────────────────────────────────────

test("jsonType: null", () => assert.equal(jsonType(null), "null"));
test("jsonType: array", () => assert.equal(jsonType([]), "array"));
test("jsonType: object", () => assert.equal(jsonType({}), "object"));
test("jsonType: string", () => assert.equal(jsonType("hi"), "string"));
test("jsonType: number", () => assert.equal(jsonType(42), "number"));
test("jsonType: boolean", () => assert.equal(jsonType(false), "boolean"));

// ── getAtPath ─────────────────────────────────────────────────────────────────

test("getAtPath: top-level key", () => {
  assert.equal(getAtPath({ id: 1 }, "id"), 1);
});
test("getAtPath: nested key", () => {
  assert.equal(getAtPath({ user: { name: "Aarav" } }, "user.name"), "Aarav");
});
test("getAtPath: array index", () => {
  assert.equal(getAtPath({ items: ["a", "b"] }, "items[0]"), "a");
});
test("getAtPath: nested after array index", () => {
  assert.equal(getAtPath({ items: [{ id: 7 }] }, "items[0].id"), 7);
});
test("getAtPath: missing key returns undefined", () => {
  assert.equal(getAtPath({ id: 1 }, "missing"), undefined);
});
test("getAtPath: response path returns root", () => {
  const obj = { id: 1 };
  assert.equal(getAtPath(obj, "response"), obj);
});
test("getAtPath: empty path returns root", () => {
  const obj = { id: 1 };
  assert.equal(getAtPath(obj, ""), obj);
});

// ── inferArrayItemType ────────────────────────────────────────────────────────

test("inferArrayItemType: empty array → null", () => {
  assert.equal(inferArrayItemType([]), null);
});
test("inferArrayItemType: uniform numbers → { type: 'number' }", () => {
  assert.deepEqual(inferArrayItemType([1, 2, 3]), { type: "number" });
});
test("inferArrayItemType: uniform objects → { type: 'object' }", () => {
  assert.deepEqual(inferArrayItemType([{ a: 1 }, { b: 2 }]), { type: "object" });
});
test("inferArrayItemType: mixed types → null", () => {
  assert.equal(inferArrayItemType([1, "two", true]), null);
});

// ── generateSchema ────────────────────────────────────────────────────────────

test("generateSchema: flat object produces one rule per field", () => {
  const rules = generateSchema({ id: 1, name: "Alice" });
  const paths = rules.map((r) => r.path);
  assert.ok(paths.includes("id"));
  assert.ok(paths.includes("name"));
});

test("generateSchema: fields default to required=false", () => {
  const rules = generateSchema({ id: 1 });
  assert.equal(rules.every((r) => r.required === false), true);
});

test("generateSchema: nested object produces rules for nested paths", () => {
  const rules = generateSchema({ user: { id: 1, email: "a@b.com" } });
  const paths = rules.map((r) => r.path);
  assert.ok(paths.includes("user"));
  assert.ok(paths.includes("user.id"));
  assert.ok(paths.includes("user.email"));
});

test("generateSchema: array produces an array rule", () => {
  const rules = generateSchema({ items: [1, 2, 3] });
  const arrayRule = rules.find((r) => r.path === "items");
  assert.equal(arrayRule?.type, "array");
  assert.deepEqual(arrayRule?.items, { type: "number" });
});

test("generateSchema: primitive root produces one rule", () => {
  const rules = generateSchema(42);
  assert.equal(rules.length, 1);
  assert.equal(rules[0].type, "number");
});

test("generateSchema: root arrays generate item field rules", () => {
  const rules = generateSchema([{ id: 1 }, { id: 2, label: "x" }]);
  assert.ok(rules.some((rule) => rule.path === "response" && rule.type === "array"));
  assert.ok(rules.some((rule) => rule.path === "response[0].id"));
  assert.ok(rules.some((rule) => rule.path === "response[0].label"));
});

test("validateResponse: generated root array object schema validates later items", () => {
  const rules = generateSchema([{ id: 1, user: { email: "a@example.com" } }]);
  const invalid = validateResponse([{ id: 1, user: { email: "a@example.com" } }, { id: "bad", user: { email: "b@example.com" } }], rules);
  assert.ok(invalid.issues.some((issue) => issue.path === "response[1].id" && issue.rule === "type"));

  const valid = validateResponse([{ id: 1, user: { email: "a@example.com" } }, { id: 2, user: { email: "b@example.com" } }], rules);
  assert.equal(valid.passed, true);
  assert.equal(valid.issues.length, 0);
});

// ── validateResponse — passing cases ─────────────────────────────────────────

test("validateResponse: empty rules always passes", () => {
  const result = validateResponse({ id: 1 }, []);
  assert.equal(result.passed, true);
  assert.equal(result.issues.length, 0);
});

test("validateResponse: null rules array passes", () => {
  const result = validateResponse({ id: 1 }, null);
  assert.equal(result.passed, true);
});

test("validateResponse: response satisfies all rules", () => {
  const rules = [
    { path: "id", type: "number", required: true, allowedValues: null, additionalFields: "allow", items: null },
    { path: "name", type: "string", required: true, allowedValues: null, additionalFields: "allow", items: null },
  ];
  const result = validateResponse({ id: 1, name: "Alice" }, rules);
  assert.equal(result.passed, true);
  assert.equal(result.issues.length, 0);
});

// ── validateResponse — required fields ───────────────────────────────────────

test("validateResponse: missing required field → error", () => {
  const rules = [{ path: "id", type: "number", required: true, allowedValues: null, additionalFields: "allow", items: null }];
  const result = validateResponse({ name: "Alice" }, rules);
  assert.equal(result.passed, false);
  assert.equal(result.issues.length, 1);
  assert.equal(result.issues[0].rule, "required");
  assert.equal(result.issues[0].path, "id");
});

test("validateResponse: missing optional field → no error", () => {
  const rules = [{ path: "optional_field", type: "string", required: false, allowedValues: null, additionalFields: "allow", items: null }];
  const result = validateResponse({ id: 1 }, rules);
  assert.equal(result.passed, true);
  assert.equal(result.issues.length, 0);
});

// ── validateResponse — type mismatches ────────────────────────────────────────

test("validateResponse: number field contains string → error", () => {
  const rules = [{ path: "id", type: "number", required: true, allowedValues: null, additionalFields: "allow", items: null }];
  const result = validateResponse({ id: "42" }, rules);
  assert.equal(result.passed, false);
  const issue = result.issues.find((i) => i.rule === "type");
  assert.ok(issue);
  assert.equal(issue.expected, "number");
  assert.equal(issue.actual, "string");
});

test("validateResponse: boolean field contains number → error", () => {
  const rules = [{ path: "active", type: "boolean", required: false, allowedValues: null, additionalFields: "allow", items: null }];
  const result = validateResponse({ active: 1 }, rules);
  const issue = result.issues.find((i) => i.rule === "type");
  assert.ok(issue);
  assert.equal(issue.actual, "number");
});

test("validateResponse: null type rule accepts null value", () => {
  const rules = [{ path: "deletedAt", type: "null", required: false, allowedValues: null, additionalFields: "allow", items: null }];
  const result = validateResponse({ deletedAt: null }, rules);
  assert.equal(result.passed, true);
});

test("validateResponse: any type rule accepts any value", () => {
  const rules = [{ path: "meta", type: "any", required: false, allowedValues: null, additionalFields: "allow", items: null }];
  assert.equal(validateResponse({ meta: 1 }, rules).passed, true);
  assert.equal(validateResponse({ meta: "str" }, rules).passed, true);
  assert.equal(validateResponse({ meta: null }, rules).passed, true);
});

// ── validateResponse — nested objects ────────────────────────────────────────

test("validateResponse: nested required field missing → error", () => {
  const rules = [
    { path: "user", type: "object", required: true, allowedValues: null, additionalFields: "allow", items: null },
    { path: "user.id", type: "number", required: true, allowedValues: null, additionalFields: "allow", items: null },
  ];
  const result = validateResponse({ user: { name: "Alice" } }, rules);
  assert.equal(result.passed, false);
  assert.ok(result.issues.some((i) => i.path === "user.id" && i.rule === "required"));
});

test("validateResponse: nested type mismatch → error", () => {
  const rules = [{ path: "user.id", type: "number", required: true, allowedValues: null, additionalFields: "allow", items: null }];
  const result = validateResponse({ user: { id: "not-a-number" } }, rules);
  assert.equal(result.passed, false);
  assert.ok(result.issues.some((i) => i.rule === "type" && i.path === "user.id"));
});

// ── validateResponse — arrays ─────────────────────────────────────────────────

test("validateResponse: empty array passes array type check", () => {
  const rules = [{ path: "tags", type: "array", required: false, allowedValues: null, additionalFields: "allow", items: null }];
  const result = validateResponse({ tags: [] }, rules);
  assert.equal(result.passed, true);
});

test("validateResponse: array item type mismatch → error", () => {
  const rules = [{ path: "ids", type: "array", required: false, allowedValues: null, additionalFields: "allow", items: { type: "number" } }];
  const result = validateResponse({ ids: [1, "two", 3] }, rules);
  assert.equal(result.passed, false);
  assert.ok(result.issues.some((i) => i.rule === "array_item_type" && i.path === "ids[1]"));
});

test("validateResponse: validates every legacy array item with precise paths", () => {
  const rules = [
    { path: "items", type: "array", required: true, additionalFields: "allow", items: { type: "object" } },
    { path: "items[0].id", type: "number", required: true, additionalFields: "allow" },
  ];
  const result = validateResponse({ items: [{ id: 1 }, { id: "bad" }, {}] }, rules);
  assert.ok(result.issues.some((issue) => issue.path === "items[1].id" && issue.rule === "type"));
  assert.ok(result.issues.some((issue) => issue.path === "items[2].id" && issue.rule === "required"));
  assert.equal(result.summary.total, 2);
  assert.equal(result.summary.failed, 1);
});

test("validateResponse: nested arrays validate each object item", () => {
  const rules = [{ path: "groups", type: "array", items: { type: "object" } },
    { path: "groups[0].items", type: "array", items: { type: "object" } },
    { path: "groups[0].items[0].id", type: "number", required: true }];
  const result = validateResponse({ groups: [{ items: [{ id: 1 }, {}] }, { items: [{ id: "bad" }] }] }, rules);
  assert.ok(result.issues.some((issue) => issue.path === "groups[0].items[1].id" && issue.rule === "required"));
  assert.ok(result.issues.some((issue) => issue.path === "groups[1].items[0].id" && issue.rule === "type"));
});

test("validateResponse: root array and null values are checked", () => {
  const arrayRules = [{ path: "response", type: "array", items: { type: "number" } }];
  assert.equal(validateResponse([], arrayRules).passed, true);
  const nullRules = [{ path: "response", type: "null", required: true }];
  assert.equal(validateResponse(null, nullRules).passed, true);
  assert.equal(validateResponse({ value: null }, [{ path: "value", type: "string" }]).issues[0].actual, "null");
});

test("validateResponse: no items schema → array item types not checked", () => {
  const rules = [{ path: "data", type: "array", required: false, allowedValues: null, additionalFields: "allow", items: null }];
  const result = validateResponse({ data: [1, "two", true] }, rules);
  assert.equal(result.passed, true);
});

// ── validateResponse — null response ─────────────────────────────────────────

test("validateResponse: null response with rules → error", () => {
  const rules = [{ path: "id", type: "number", required: true, allowedValues: null, additionalFields: "allow", items: null }];
  const result = validateResponse(null, rules);
  assert.equal(result.passed, false);
  assert.ok(result.issues.some((i) => i.rule === "not_null"));
});

// ── validateResponse — allowed values ────────────────────────────────────────

test("validateResponse: value in allowedValues → passes", () => {
  const rules = [{ path: "status", type: "string", required: true, allowedValues: ["active", "inactive"], additionalFields: "allow", items: null }];
  const result = validateResponse({ status: "active" }, rules);
  assert.equal(result.passed, true);
});

test("validateResponse: value not in allowedValues → error", () => {
  const rules = [{ path: "status", type: "string", required: true, allowedValues: ["active", "inactive"], additionalFields: "allow", items: null }];
  const result = validateResponse({ status: "deleted" }, rules);
  assert.equal(result.passed, false);
  assert.ok(result.issues.some((i) => i.rule === "allowed_values"));
});

test("validateResponse: object value in allowedValues matches by deep equality", () => {
  const rules = [{ path: "role", type: "object", required: false, allowedValues: [{ name: "admin" }], additionalFields: "allow", items: null }];
  const result = validateResponse({ role: { name: "admin" } }, rules);
  assert.equal(result.passed, true);
});

// ── validateResponse — additional fields ──────────────────────────────────────

test("validateResponse: additional field with warn policy → warning not error", () => {
  const rules = [
    { path: "", type: "object", required: false, allowedValues: null, additionalFields: "warn", items: null },
    { path: "id", type: "number", required: false, allowedValues: null, additionalFields: "allow", items: null },
  ];
  // "extra" is not in the known fields
  const result = validateResponse({ id: 1, extra: "surprise" }, rules);
  assert.ok(result.issues.some((i) => i.severity === "warning" && i.rule === "additional_field"));
  assert.equal(result.passed, true); // warnings don't fail
});

test("validateResponse: additional field with error policy → error", () => {
  const rules = [
    { path: "", type: "object", required: false, allowedValues: null, additionalFields: "error", items: null },
    { path: "id", type: "number", required: false, allowedValues: null, additionalFields: "allow", items: null },
  ];
  const result = validateResponse({ id: 1, extra: "bad" }, rules);
  assert.equal(result.passed, false);
  assert.ok(result.issues.some((i) => i.severity === "error" && i.rule === "additional_field"));
});

test("validateResponse: additional field with allow policy → no issue", () => {
  const rules = [
    { path: "id", type: "number", required: false, allowedValues: null, additionalFields: "allow", items: null },
  ];
  const result = validateResponse({ id: 1, extra: "ok" }, rules);
  assert.equal(result.passed, true);
  assert.equal(result.issues.length, 0);
});

// ── validateResponse — older contracts without validationRules ────────────────

test("validateResponse: undefined rules treats as empty → passes", () => {
  const result = validateResponse({ id: 1 }, undefined);
  assert.equal(result.passed, true);
});

test("validateResponse: null rules array → passes (no rules configured)", () => {
  const result = validateResponse({ id: 1 }, null);
  assert.equal(result.passed, true);
});

// ── summary counts ────────────────────────────────────────────────────────────

test("validateResponse: summary counts are accurate", () => {
  const rules = [
    { path: "id", type: "number", required: true, allowedValues: null, additionalFields: "allow", items: null },
    { path: "name", type: "string", required: true, allowedValues: null, additionalFields: "allow", items: null },
    { path: "status", type: "string", required: false, allowedValues: ["active"], additionalFields: "allow", items: null },
  ];
  const result = validateResponse({ id: 1, name: "Alice", status: "deleted" }, rules);
  assert.equal(result.summary.total, 3);
  assert.equal(result.summary.failed, 1);  // status not in allowed
  assert.equal(result.summary.passed, 2);
  assert.equal(result.summary.warnings, 0);
});

test("validateResponse: nested field failures count distinct rules and issues", () => {
  const rules = [
    { path: "user", type: "object", additionalFields: "allow" },
    { path: "user.id", type: "number", required: true },
    { path: "user.email", type: "string", required: true },
  ];
  const result = validateResponse({ user: { id: "bad", email: 42 } }, rules);
  assert.equal(result.summary.failed, 2);
  assert.equal(result.summary.errors, 2);
  assert.deepEqual(result.issues.map((issue) => issue.path), ["user.id", "user.email"]);
});

// ── server routes for validation (integration) ──────────────────────────────

import { createApp } from "./server.js";

async function withApp(run) {
  const app = createApp({ databaseConnected: () => false, performLiveRequest: async () => ({ status: 200, statusText: "OK", headers: {}, contentType: "application/json", body: "{}", size: 2, elapsed: 0 }) });
  const server = await new Promise((resolve) => { const s = app.listen(0, () => resolve(s)); });
  try { await run(`http://127.0.0.1:${server.address().port}`); } finally { await new Promise((r) => server.close(r)); }
}

test("POST /api/validate with no rules → skipped (not passed)", async () => {
  await withApp(async (base) => {
    const res = await fetch(`${base}/api/validate`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ response: { id: 1 }, rules: [] }) });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.equal(data.status, "skipped");
    assert.equal(data.configured, false);
    assert.equal(data.passed, null);
    assert.match(data.message, /no validation rules/i);
  });
});

test("POST /api/validate detects type mismatch", async () => {
  await withApp(async (base) => {
    const rules = [{ path: "id", type: "number", required: true, allowedValues: null, additionalFields: "allow", items: null }];
    const res = await fetch(`${base}/api/validate`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ response: { id: "not-number" }, rules }) });
    const data = await res.json();
    assert.equal(data.passed, false);
    assert.ok(data.issues.some((i) => i.rule === "type"));
  });
});

test("POST /api/validate requires response field", async () => {
  await withApp(async (base) => {
    const res = await fetch(`${base}/api/validate`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rules: [] }) });
    assert.equal(res.status, 400);
  });
});

test("POST /api/generate-schema produces rules from sample", async () => {
  await withApp(async (base) => {
    const sample = { id: 1, name: "Alice", active: true };
    const res = await fetch(`${base}/api/generate-schema`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sample }) });
    const data = await res.json();
    assert.equal(data.success, true);
    assert.ok(Array.isArray(data.rules));
    const paths = data.rules.map((r) => r.path);
    assert.ok(paths.includes("id"));
    assert.ok(paths.includes("name"));
    assert.ok(paths.includes("active"));
  });
});

test("POST /api/generate-schema requires sample", async () => {
  await withApp(async (base) => {
    const res = await fetch(`${base}/api/generate-schema`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({}) });
    assert.equal(res.status, 400);
  });
});

// ── validateRules ─────────────────────────────────────────────────────────────

test("validateRules: null rules are valid (no rules configured)", () => {
  const result = validateRules(null);
  assert.equal(result.valid, true);
  assert.equal(result.errors.length, 0);
});

test("validateRules: undefined rules are valid (no rules configured)", () => {
  const result = validateRules(undefined);
  assert.equal(result.valid, true);
  assert.equal(result.errors.length, 0);
});

test("validateRules: empty array is valid", () => {
  const result = validateRules([]);
  assert.equal(result.valid, true);
  assert.equal(result.errors.length, 0);
});

test("validateRules: non-array rules value is invalid", () => {
  const result = validateRules("not-an-array");
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((e) => e.includes("must be an array")));
});

test("validateRules: null rule entry is rejected", () => {
  const result = validateRules([null]);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((e) => e.includes("index 0") && e.includes("null")));
});

test("validateRules: rule missing path property is rejected", () => {
  const result = validateRules([{ type: "string" }]);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((e) => e.includes("path")));
});

test("validateRules: rule with non-string path is rejected", () => {
  const result = validateRules([{ path: 42, type: "string" }]);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((e) => e.includes("path") && e.includes("string")));
});

test("validateRules: rule with empty-string path is accepted (root object target)", () => {
  // path="" targets the root response object — this is a valid, used convention.
  const result = validateRules([{ path: "", type: "object" }]);
  assert.equal(result.valid, true);
});

test("validateRules: rule with whitespace-only path is rejected", () => {
  const result = validateRules([{ path: "   ", type: "string" }]);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((e) => e.includes("whitespace")));
});

test("validateRules: rule missing type property is rejected", () => {
  const result = validateRules([{ path: "id" }]);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((e) => e.includes("type")));
});

test("validateRules: rule with invalid type string is rejected", () => {
  const result = validateRules([{ path: "id", type: "integer" }]);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((e) => e.includes("integer") && e.includes("not valid")));
});

test("validateRules: rule with non-string type is rejected", () => {
  const result = validateRules([{ path: "id", type: 42 }]);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((e) => e.includes("type") && e.includes("string")));
});

test("validateRules: all valid rule types are accepted", () => {
  const validTypes = ["string", "number", "boolean", "object", "array", "null", "any"];
  for (const type of validTypes) {
    const result = validateRules([{ path: "field", type }]);
    assert.equal(result.valid, true, `Expected type "${type}" to be valid`);
  }
});

test("validateRules: rule with invalid allowedValues type is rejected", () => {
  const result = validateRules([{ path: "status", type: "string", allowedValues: "active" }]);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((e) => e.includes("allowedValues")));
});

test("validateRules: rule with null allowedValues is accepted", () => {
  const result = validateRules([{ path: "status", type: "string", allowedValues: null }]);
  assert.equal(result.valid, true);
});

test("validateRules: rule with invalid additionalFields value is rejected", () => {
  const result = validateRules([{ path: "", type: "object", additionalFields: "ignore" }]);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((e) => e.includes("additionalFields") && e.includes("ignore")));
});

test("validateRules: rule with valid additionalFields values are accepted", () => {
  for (const af of ["allow", "warn", "error"]) {
    const result = validateRules([{ path: "", type: "object", additionalFields: af }]);
    assert.equal(result.valid, true, `Expected additionalFields "${af}" to be valid`);
  }
});

test("validateRules: rule with non-object items is rejected", () => {
  const result = validateRules([{ path: "arr", type: "array", items: "number" }]);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((e) => e.includes("items")));
});

test("validateRules: rule with invalid items.type is rejected", () => {
  const result = validateRules([{ path: "arr", type: "array", items: { type: "integer" } }]);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((e) => e.includes("items.type") && e.includes("integer")));
});

test("validateRules: rule with null items is accepted", () => {
  const result = validateRules([{ path: "arr", type: "array", items: null }]);
  assert.equal(result.valid, true);
});

test("validateRules: fully valid rule set is accepted", () => {
  const rules = [
    { path: "id", type: "number", required: true, allowedValues: null, additionalFields: "allow", items: null },
    { path: "tags", type: "array", required: false, allowedValues: null, additionalFields: "allow", items: { type: "string" } },
    { path: "meta", type: "object", required: false, allowedValues: null, additionalFields: "warn", items: null },
  ];
  const result = validateRules(rules);
  assert.equal(result.valid, true);
  assert.equal(result.errors.length, 0);
});

test("validateRules: multiple malformed rules accumulate errors for all indices", () => {
  const result = validateRules([
    null,
    { type: "string" },
    { path: "field", type: "badtype" },
  ]);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((e) => e.includes("index 0")));
  assert.ok(result.errors.some((e) => e.includes("index 1") && e.includes("path")));
  assert.ok(result.errors.some((e) => e.includes("index 2") && e.includes("badtype")));
});

// ── API-level rule validation (POST /api/contracts) ───────────────────────────

function makeContractStore(initial = []) {
  const store = [...initial];
  const applyUpdate = (doc, update) => {
    const next = { ...doc };
    for (const [k, v] of Object.entries(update)) {
      if (k === "$inc") for (const [f, d] of Object.entries(v)) next[f] = (typeof next[f] === "number" ? next[f] : 0) + d;
      else if (k === "$set") Object.assign(next, v);
      else if (k === "$max") for (const [f, m] of Object.entries(v)) next[f] = Math.max(typeof next[f] === "number" ? next[f] : -Infinity, m);
      else next[k] = v;
    }
    return next;
  };
  return {
    find: () => ({ sort: () => ({ limit: () => ({ lean: () => Promise.resolve([...store]) }) }) }),
    create: (data) => {
      const doc = { _id: `c-${Math.random().toString(36).slice(2)}`, ...data };
      store.push(doc);
      return Promise.resolve(doc);
    },
    findById: (id) => ({ lean: () => Promise.resolve(store.find((c) => String(c._id) === String(id)) ?? null) }),
    findOneAndUpdate: (filter, update) => {
      const i = store.findIndex((c) => Object.entries(filter).every(([k, v]) => v === null ? (c[k] === null || c[k] === undefined) : String(c[k]) === String(v)));
      if (i === -1) return { lean: () => Promise.resolve(null) };
      store[i] = applyUpdate(store[i], update);
      return { lean: () => Promise.resolve(store[i]) };
    },
    findByIdAndUpdate: (id, update) => {
      const i = store.findIndex((c) => String(c._id) === String(id));
      if (i === -1) return { lean: () => Promise.resolve(null) };
      store[i] = applyUpdate(store[i], update);
      return { lean: () => Promise.resolve(store[i]) };
    },
    findByIdAndDelete: (id) => {
      const i = store.findIndex((c) => String(c._id) === String(id));
      if (i === -1) return Promise.resolve(null);
      return Promise.resolve(store.splice(i, 1)[0]);
    },
  };
}

function makeBaselineVersionStore() {
  const versions = [];
  return {
    create: async (doc) => {
      const created = { _id: `bv-${versions.length + 1}`, ...doc, createdAt: new Date() };
      versions.push(created);
      return created;
    },
    find: (query = {}) => ({
      sort: () => ({
        lean: async () => versions.filter((v) => !query.endpointId || String(v.endpointId) === String(query.endpointId)),
      }),
    }),
    findOne: (query = {}) => ({
      lean: async () => versions.find((v) => Object.entries(query).every(([k, val]) => String(v[k]) === String(val))) ?? null,
    }),
  };
}

async function withContractApp(contracts, run) {
  const app = createApp({
    databaseConnected: () => true,
    contractModel: makeContractStore(contracts),
    baselineVersionModel: makeBaselineVersionStore(),
    performLiveRequest: async () => ({ status: 200, statusText: "OK", headers: {}, contentType: "application/json", body: "{}", size: 2, elapsed: 0 }),
  });
  const server = await new Promise((resolve) => { const s = app.listen(0, () => resolve(s)); });
  try { await run(`http://127.0.0.1:${server.address().port}`); } finally { await new Promise((r) => server.close(r)); }
}

test("POST /api/contracts rejects malformed validationRules (null entry)", async () => {
  await withContractApp([], async (base) => {
    const res = await fetch(`${base}/api/contracts`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "API", url: "https://example.com/api", baseline: {}, validationRules: [null] }),
    });
    assert.equal(res.status, 400);
    const data = await res.json();
    assert.ok(data.error.includes("validationRules") || data.error.includes("null"));
  });
});

test("POST /api/contracts rejects rules missing path", async () => {
  await withContractApp([], async (base) => {
    const res = await fetch(`${base}/api/contracts`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "API", url: "https://example.com/api", baseline: {}, validationRules: [{ type: "string" }] }),
    });
    assert.equal(res.status, 400);
    const data = await res.json();
    assert.ok(data.error.toLowerCase().includes("path") || data.error.includes("validationRules"));
  });
});

test("POST /api/contracts rejects rules with invalid type", async () => {
  await withContractApp([], async (base) => {
    const res = await fetch(`${base}/api/contracts`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "API", url: "https://example.com/api", baseline: {}, validationRules: [{ path: "id", type: "integer" }] }),
    });
    assert.equal(res.status, 400);
    const data = await res.json();
    assert.ok(data.error.includes("integer") || data.error.includes("validationRules"));
  });
});

test("POST /api/contracts accepts null validationRules", async () => {
  await withContractApp([], async (base) => {
    const res = await fetch(`${base}/api/contracts`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "API", url: "https://example.com/api", baseline: {}, validationRules: null }),
    });
    assert.equal(res.status, 201);
  });
});

test("POST /api/contracts accepts well-formed validationRules", async () => {
  await withContractApp([], async (base) => {
    const rules = [{ path: "id", type: "number", required: true, allowedValues: null, additionalFields: "allow", items: null }];
    const res = await fetch(`${base}/api/contracts`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "API", url: "https://example.com/api", baseline: {}, validationRules: rules }),
    });
    assert.equal(res.status, 201);
  });
});

test("PUT /api/contracts/:id rejects malformed validationRules", async () => {
  const store = [{ _id: "c1", name: "API", url: "https://example.com", baseline: {}, validationRules: null }];
  await withContractApp(store, async (base) => {
    const res = await fetch(`${base}/api/contracts/c1`, {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ validationRules: [{ path: 123, type: "string" }] }),
    });
    assert.equal(res.status, 400);
    const data = await res.json();
    assert.ok(data.error.includes("validationRules") || data.error.toLowerCase().includes("path"));
  });
});

test("PUT /api/contracts/:id accepts well-formed validationRules update", async () => {
  const store = [{ _id: "c1", name: "API", url: "https://example.com", baseline: {}, validationRules: null }];
  await withContractApp(store, async (base) => {
    const rules = [{ path: "id", type: "number", required: false, allowedValues: null, additionalFields: "allow", items: null }];
    const res = await fetch(`${base}/api/contracts/c1`, {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ validationRules: rules }),
    });
    assert.equal(res.status, 200);
  });
});

// ── POST /api/validate — rule validation guard ────────────────────────────────

test("POST /api/validate rejects malformed rules (null entry) → 400", async () => {
  await withContractApp([], async (base) => {
    const res = await fetch(`${base}/api/validate`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ response: { id: 1 }, rules: [null] }),
    });
    assert.equal(res.status, 400);
    const data = await res.json();
    assert.equal(data.success, false);
    assert.ok(typeof data.error === "string" && data.error.length > 0);
  });
});

test("POST /api/validate rejects rules missing path → 400", async () => {
  await withContractApp([], async (base) => {
    const res = await fetch(`${base}/api/validate`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ response: { id: 1 }, rules: [{ type: "number" }] }),
    });
    assert.equal(res.status, 400);
    const data = await res.json();
    assert.equal(data.success, false);
    assert.ok(data.error.toLowerCase().includes("path"));
  });
});

test("POST /api/validate rejects rules with missing type → 400", async () => {
  await withContractApp([], async (base) => {
    const res = await fetch(`${base}/api/validate`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ response: { id: 1 }, rules: [{ path: "id" }] }),
    });
    assert.equal(res.status, 400);
    const data = await res.json();
    assert.equal(data.success, false);
    assert.ok(data.error.toLowerCase().includes("type"));
  });
});

test("POST /api/validate rejects rules with invalid type value → 400", async () => {
  await withContractApp([], async (base) => {
    const res = await fetch(`${base}/api/validate`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ response: { id: 1 }, rules: [{ path: "id", type: "integer" }] }),
    });
    assert.equal(res.status, 400);
    const data = await res.json();
    assert.equal(data.success, false);
    assert.ok(data.error.includes("integer") || data.error.toLowerCase().includes("type"));
  });
});

test("POST /api/validate rejects whitespace-only path → 400", async () => {
  await withContractApp([], async (base) => {
    const res = await fetch(`${base}/api/validate`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ response: { id: 1 }, rules: [{ path: "   ", type: "number" }] }),
    });
    assert.equal(res.status, 400);
    const data = await res.json();
    assert.equal(data.success, false);
    assert.ok(data.error.toLowerCase().includes("whitespace") || data.error.toLowerCase().includes("path"));
  });
});

test("POST /api/validate rejects string rules → 400", async () => {
  await withContractApp([], async (base) => {
    const res = await fetch(`${base}/api/validate`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ response: { id: 1 }, rules: "not-an-array" }),
    });
    assert.equal(res.status, 400);
    const data = await res.json();
    assert.equal(data.success, false);
    assert.ok(typeof data.error === "string" && data.error.length > 0);
  });
});

test("POST /api/validate rejects plain-object rules → 400", async () => {
  await withContractApp([], async (base) => {
    const res = await fetch(`${base}/api/validate`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ response: { id: 1 }, rules: { path: "id", type: "number" } }),
    });
    assert.equal(res.status, 400);
    const data = await res.json();
    assert.equal(data.success, false);
    assert.ok(typeof data.error === "string" && data.error.length > 0);
  });
});

test("POST /api/validate with null rules → 200 skipped (not passed)", async () => {
  await withContractApp([], async (base) => {
    const res = await fetch(`${base}/api/validate`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ response: { id: 1 }, rules: null }),
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.equal(data.status, "skipped");
    assert.equal(data.configured, false);
    assert.equal(data.passed, null);
    assert.match(data.message, /no validation rules/i);
  });
});

test("POST /api/validate with undefined rules (omitted) → 200 skipped (not passed)", async () => {
  await withContractApp([], async (base) => {
    const res = await fetch(`${base}/api/validate`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ response: { id: 1 } }),
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.equal(data.status, "skipped");
    assert.equal(data.configured, false);
    assert.equal(data.passed, null);
    assert.match(data.message, /no validation rules/i);
  });
});

test("POST /api/validate with empty array rules → 200 skipped (not passed)", async () => {
  await withContractApp([], async (base) => {
    const res = await fetch(`${base}/api/validate`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ response: { id: 1 }, rules: [] }),
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.equal(data.status, "skipped");
    assert.equal(data.configured, false);
    assert.equal(data.passed, null);
    assert.match(data.message, /no validation rules/i);
  });
});

test("POST /api/validate requires a structured JSON object or array response → 400", async () => {
  await withContractApp([], async (base) => {
    const rules = [{ path: "id", type: "number", required: true }];
    for (const badBody of ["text", 42, null, true]) {
      const res = await fetch(`${base}/api/validate`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ response: badBody, rules }),
      });
      assert.equal(res.status, 400, `Expected 400 for response=${JSON.stringify(badBody)}`);
      const data = await res.json();
      assert.equal(data.success, false);
      assert.match(data.error, /JSON object or array/i);
    }
  });
});

test("POST /api/validate with valid rules executes and returns result → 200", async () => {
  await withContractApp([], async (base) => {
    const rules = [
      { path: "id", type: "number", required: true, allowedValues: null, additionalFields: "allow", items: null },
      { path: "user", type: "object", required: false, allowedValues: null, additionalFields: "warn", items: null },
      { path: "user.nickname", type: "string", required: false, allowedValues: null, additionalFields: "allow", items: null },
    ];
    const passRes = await fetch(`${base}/api/validate`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ response: { id: 42 }, rules }),
    });
    assert.equal(passRes.status, 200);
    const passData = await passRes.json();
    assert.equal(passData.success, true);
    assert.equal(passData.status, "passed");
    assert.equal(passData.configured, true);
    assert.equal(passData.passed, true);
    assert.equal(passData.issues.length, 0);

    const warnRes = await fetch(`${base}/api/validate`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ response: { id: 42, user: { extra: true } }, rules }),
    });
    assert.equal(warnRes.status, 200);
    const warnData = await warnRes.json();
    assert.equal(warnData.success, true);
    assert.equal(warnData.status, "warning");
    assert.equal(warnData.configured, true);
    assert.equal(warnData.passed, true);
    assert.equal(warnData.summary.warnings, 1);
    assert.equal(warnData.issues[0].severity, "warning");
  });
});

test("POST /api/validate with valid rules detects a failure → 200 with passed:false", async () => {
  await withContractApp([], async (base) => {
    const rules = [{ path: "id", type: "number", required: true, allowedValues: null, additionalFields: "allow", items: null }];
    const res = await fetch(`${base}/api/validate`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ response: { id: "not-a-number" }, rules }),
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.equal(data.status, "failed");
    assert.equal(data.configured, true);
    assert.equal(data.passed, false);
    assert.ok(data.issues.length > 0);
  });
});
