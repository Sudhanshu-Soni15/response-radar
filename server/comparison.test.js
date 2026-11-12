import assert from "node:assert/strict";
import test from "node:test";
import { compareResponses, parseJson } from "./comparison.js";

test("detects added fields", () => {
  const result = compareResponses({ user: { id: 1 } }, { user: { id: 1, role: "admin" } });
  assert.equal(result.changes[0].path, "user.role");
  assert.equal(result.changes[0].kind, "added");
});

test("detects removed nested fields", () => {
  const result = compareResponses({ user: { price: 25 } }, { user: {} });
  assert.equal(result.changes[0].path, "user.price");
  assert.equal(result.changes[0].severity, "breaking");
});

test("detects type changes but not ordinary values", () => {
  assert.equal(compareResponses({ count: 25 }, { count: 30 }).changes.length, 0);
  assert.equal(compareResponses({ count: 25 }, { count: "25" }).changes[0].kind, "type_changed");
});

test("reports invalid JSON", () => assert.throws(() => parseJson('{ "id": }'), /invalid JSON/));

test("compares nested objects and ignores primitive value changes", () => {
  const result = compareResponses({ user: { id: 1, active: true } }, { user: { id: 9, active: false } });
  assert.deepEqual(result.changes, []);
});

test("compares root arrays and reports precise nested item paths", () => {
  const result = compareResponses(
    [{ id: 1, value: 3 }, { id: 2, value: 4 }],
    [{ id: 1, value: "3" }, { id: 2, value: 4 }],
  );
  assert.equal(result.changes[0].path, "response[0].value");
  assert.equal(result.changes[0].kind, "type_changed");
});

test("compares nested arrays of objects and primitives", () => {
  const before = { groups: [{ items: [{ id: 1, value: 1 }, { id: 2, value: 2 }] }], values: ["a", "b"] };
  const after = { groups: [{ items: [{ id: 1, value: 1 }, { id: 2, value: "2" }] }], values: ["a", 2] };
  const result = compareResponses(before, after);
  assert.deepEqual(result.changes.map(({ path, kind }) => [path, kind]), [
    ["groups[0].items[1].value", "type_changed"],
    ["values[1]", "type_changed"],
  ]);
});

test("handles null values and empty arrays", () => {
  const result = compareResponses({ value: null, items: [] }, { value: {}, items: [] });
  assert.equal(result.changes.length, 1);
  assert.equal(result.changes[0].path, "value");
  assert.equal(result.changes[0].kind, "type_changed");
});

test("object arrays with unique IDs ignore reordering and ordinary field value changes", () => {
  const result = compareResponses(
    { items: [{ id: 1, name: "A" }, { id: 2, name: "B" }] },
    { items: [{ id: 2, name: "B changed" }, { id: 1, name: "A" }] },
  );
  assert.deepEqual(result.changes, []);
  assert.equal(result.summary.unchanged, true);
});

test("changing a unique ID reports one removed item and one added item", () => {
  const result = compareResponses([{ id: 1, value: "a" }], [{ id: 2, value: "a" }]);
  assert.deepEqual(result.changes.map(({ path, kind }) => [path, kind]), [
    ["response[0]", "removed"],
    ["response[0]", "added"],
  ]);
});

test("contract required rules control removals only when explicitly boolean", () => {
  const before = { user: { id: 1, email: "a@example.com", alias: "A" } };
  const after = { user: {} };
  const rules = [
    { path: "user.id", required: true },
    { path: "user.email", required: false },
  ];
  const result = compareResponses(before, after, rules);
  assert.deepEqual(result.changes.map(({ path, severity }) => [path, severity]), [
    ["user.id", "breaking"],
    ["user.email", "non-breaking"],
    ["user.alias", "breaking"],
  ]);
  assert.equal(compareResponses(before, after).summary.breaking, 3);
});

test("required rules match indexed array item paths", () => {
  const result = compareResponses(
    { items: [{ id: 1, note: "x" }, { id: 2, note: "y" }] },
    { items: [{ id: 1, note: "x" }, { id: 2 }] },
    [{ path: "items[0].note", required: false }],
  );
  assert.equal(result.changes[0].path, "items[1].note");
  assert.equal(result.changes[0].severity, "non-breaking");
});

test("ID matching reports removal of the first item at its baseline path", () => {
  const result = compareResponses(
    { items: [{ id: "a", name: "A" }, { id: "b", name: "B" }, { id: "c", name: "C" }] },
    { items: [{ id: "b", name: "B" }, { id: "c", name: "C" }] },
  );
  assert.deepEqual(result.changes.map(({ path, kind }) => [path, kind]), [["items[0]", "removed"]]);
});

test("ID matching reports additions at the beginning and end", () => {
  const result = compareResponses(
    [{ id: 1, value: "A" }, { id: 2, value: "B" }],
    [{ id: 0, value: "new first" }, { id: 1, value: "A" }, { id: 2, value: "B" }, { id: 3, value: "new last" }],
  );
  assert.deepEqual(result.changes.map(({ path, kind }) => [path, kind]), [
    ["response[0]", "added"],
    ["response[3]", "added"],
  ]);
  assert.equal(result.summary.added, 2);
});

test("ID matching compares shared items by identity when fields change", () => {
  const result = compareResponses(
    { items: [{ id: 1, details: { name: "A" } }, { id: 2, name: "B" }] },
    { items: [{ id: 2, name: "B" }, { id: 1, details: { name: 5 } }, { id: 3, name: "C" }] },
  );
  assert.deepEqual(result.changes.map(({ path, kind }) => [path, kind]), [
    ["items[1].details.name", "type_changed"],
    ["items[2]", "added"],
  ]);
});

test("missing or duplicate IDs fall back to index comparison", () => {
  const missingIds = compareResponses([{ a: 1 }, { b: 1 }], [{ b: 1 }, { a: 1 }]);
  assert.deepEqual(missingIds.changes.map(({ path, kind }) => [path, kind]), [
    ["response[0].a", "removed"], ["response[0].b", "added"],
    ["response[1].b", "removed"], ["response[1].a", "added"],
  ]);

  const duplicateIds = compareResponses(
    [{ id: 1, a: 1 }, { id: 1, b: 1 }],
    [{ id: 1, b: 1 }, { id: 1, a: 1 }],
  );
  assert.ok(duplicateIds.changes.some((change) => change.path === "response[0].a" && change.kind === "removed"));
});

test("ID matching handles empty arrays", () => {
  assert.deepEqual(compareResponses([], []).changes, []);
  assert.deepEqual(compareResponses([], [{ id: 1 }]).changes.map(({ path, kind }) => [path, kind]), [["response[0]", "added"]]);
  assert.deepEqual(compareResponses([{ id: 1 }], []).changes.map(({ path, kind }) => [path, kind]), [["response[0]", "removed"]]);
});
