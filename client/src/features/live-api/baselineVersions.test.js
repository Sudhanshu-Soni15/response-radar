import assert from "node:assert/strict";
import test from "node:test";
import {
  extractBaselineVersionMeta,
  formatBaselineVersionLabel,
  isVersionActive,
  normalizeBaselineHistoryResponse,
  sortBaselineVersionsDesc,
} from "./baselineVersions.js";
import { buildLocalSavedContract } from "./hooks/baselineSaveGuard.js";

test("extracts version metadata safely for versioned, legacy, and baseline-free contracts", () => {
  assert.deepEqual(
    extractBaselineVersionMeta({
      hasBaseline: true,
      activeBaselineVersionId: "bv-3",
      activeBaselineVersion: 3,
      baselineVersionCounter: 3,
    }),
    {
      hasBaseline: true,
      activeBaselineVersionId: "bv-3",
      activeBaselineVersion: 3,
      baselineVersionCounter: 3,
    },
  );
  assert.equal(
    formatBaselineVersionLabel({ activeBaselineVersion: 3, hasBaseline: true }),
    "v3",
  );

  const legacy = extractBaselineVersionMeta({ baseline: { id: 1 } });
  assert.deepEqual(legacy, {
    hasBaseline: true,
    activeBaselineVersionId: null,
    activeBaselineVersion: null,
    baselineVersionCounter: 0,
  });
  assert.equal(formatBaselineVersionLabel(legacy), "Legacy (unversioned)");

  const empty = extractBaselineVersionMeta({ baseline: null });
  assert.equal(empty.hasBaseline, false);
  assert.equal(formatBaselineVersionLabel(empty), "None");
});

test("sorts baseline versions descending without mutating input", () => {
  const input = [
    { id: "bv-1", version: 1 },
    { id: "bv-3", version: 3 },
    { id: "bv-2", version: 2 },
  ];
  const sorted = sortBaselineVersionsDesc(input);
  assert.deepEqual(sorted.map((v) => v.version), [3, 2, 1]);
  assert.deepEqual(input.map((v) => v.version), [1, 3, 2]);
});

test("identifies active version accurately and normalizes history responses", () => {
  assert.equal(isVersionActive({ id: "bv-2", active: false }, "bv-2"), true);
  assert.equal(isVersionActive({ id: "bv-1", active: true }, "bv-2"), false);

  const normalized = normalizeBaselineHistoryResponse({
    success: true,
    endpointId: "ep-1",
    activeBaselineVersionId: "bv-2",
    activeBaselineVersion: 2,
    baselineVersionCounter: 2,
    total: 2,
    versions: [
      { id: "bv-1", version: 1, active: false },
      { id: "bv-2", version: 2, active: false },
    ],
  });
  assert.equal(normalized.total, 2);
  assert.deepEqual(normalized.versions.map((v) => v.version), [2, 1]);
  assert.equal(normalized.versions[0].active, true);
  assert.equal(normalized.versions[1].active, false);

  const bad = normalizeBaselineHistoryResponse({ success: false });
  assert.deepEqual(bad.versions, []);
  assert.equal(bad.total, 0);
});

test("local baseline saves never invent MongoDB version IDs", () => {
  const saved = buildLocalSavedContract({
    snapshot: {
      name: "Offline API",
      url: "https://api.example.com/offline",
      body: { ok: true },
      status: 200,
      isJson: true,
    },
    localId: null,
    savedAt: "2026-12-28T07:30:00.000Z",
    existingContract: null,
    randomUUIDFn: () => "uuid-offline-1",
  });
  assert.equal(saved.id, "local-uuid-offline-1");
  assert.equal(saved.activeBaselineVersionId, undefined);
  assert.equal(saved.activeBaselineVersion, undefined);
  assert.equal(saved.storage, "Local");
});
