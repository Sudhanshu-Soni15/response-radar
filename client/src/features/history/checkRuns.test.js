import assert from "node:assert/strict";
import test from "node:test";
import {
  buildCheckRunQueryString,
  computePageRange,
  filterCheckRuns,
  formatBaselineReference,
  formatByteSize,
  formatDurationMs,
  formatEndpointShortId,
  formatOperationLabel,
  formatSourceLabel,
  getOutcomeDisplay,
  normalizeCheckRunPageResponse,
  sortCheckRunsDesc,
} from "./checkRuns.js";

test("formatBaselineReference distinguishes versioned, legacy, and none", () => {
  assert.equal(
    formatBaselineReference({
      baselineReferenceType: "versioned",
      baselineVersion: 3,
    }),
    "v3",
  );
  assert.equal(
    formatBaselineReference({
      baselineReferenceType: "legacy",
      baselineVersion: null,
    }),
    "Legacy (unversioned)",
  );
  assert.equal(
    formatBaselineReference({
      baselineReferenceType: "none",
      baselineVersion: null,
    }),
    "None",
  );
  assert.equal(formatBaselineReference(null), "None");
  assert.equal(
    formatBaselineReference({
      baselineReferenceType: "versioned",
      baselineVersion: null,
    }),
    "None",
  );
});

test("source, operation, and outcome display mappings cover all states", () => {
  assert.equal(formatSourceLabel("live-api"), "Live API");
  assert.equal(formatSourceLabel("test-suite"), "Test Suite");
  assert.equal(formatSourceLabel("custom"), "custom");

  assert.equal(formatOperationLabel("live-structural"), "Structural comparison");
  assert.equal(formatOperationLabel("live-validation"), "Contract validation");
  assert.equal(formatOperationLabel("suite-endpoint"), "Suite endpoint check");

  assert.equal(getOutcomeDisplay("passed").label, "Passed");
  assert.equal(getOutcomeDisplay("warning").label, "Warning");
  assert.equal(getOutcomeDisplay("failed").label, "Failed");
  assert.equal(getOutcomeDisplay("error").label, "Error");
  assert.equal(getOutcomeDisplay("skipped").label, "Skipped");
  assert.equal(getOutcomeDisplay("changed").label, "Changed");
  assert.equal(getOutcomeDisplay("not-run").label, "Not run");
  assert.equal(getOutcomeDisplay("mystery").label, "mystery");
});

test("duration, byte size, and short ID formatters handle edge values", () => {
  assert.equal(formatDurationMs(42.4), "42 ms");
  assert.equal(formatDurationMs(1520), "1.52 s");
  assert.equal(formatDurationMs(null), "—");
  assert.equal(formatDurationMs(-5), "—");

  assert.equal(formatByteSize(512), "512 B");
  assert.equal(formatByteSize(2048), "2.0 KB");
  assert.equal(formatByteSize(2 * 1024 * 1024), "2.00 MB");
  assert.equal(formatByteSize(undefined), "—");

  assert.equal(formatEndpointShortId("abc"), "abc");
  assert.equal(formatEndpointShortId("507f1f77bcf86cd799439011"), "…99439011");
  assert.equal(formatEndpointShortId(""), "—");
});

test("sortCheckRunsDesc orders newest first without mutating input", () => {
  const input = [
    { id: "run-1", executedAt: "2026-01-01T10:00:00.000Z" },
    { id: "run-3", executedAt: "2026-01-03T10:00:00.000Z" },
    { id: "run-2", executedAt: "2026-01-02T10:00:00.000Z" },
    { id: "run-2b", executedAt: "2026-01-02T10:00:00.000Z" },
  ];
  const snapshot = [...input];
  const sorted = sortCheckRunsDesc(input);
  assert.deepEqual(
    sorted.map((item) => item.id),
    ["run-3", "run-2b", "run-2", "run-1"],
  );
  assert.deepEqual(input, snapshot);
});

test("filterCheckRuns filters by source and outcome accurately", () => {
  const runs = [
    { id: "1", source: "live-api", outcome: "passed" },
    { id: "2", source: "live-api", outcome: "failed" },
    { id: "3", source: "test-suite", outcome: "passed" },
    { id: "4", source: "test-suite", outcome: "skipped" },
  ];
  assert.equal(filterCheckRuns(runs, {}).length, 4);
  assert.deepEqual(
    filterCheckRuns(runs, { source: "live-api" }).map((r) => r.id),
    ["1", "2"],
  );
  assert.deepEqual(
    filterCheckRuns(runs, { outcome: "passed" }).map((r) => r.id),
    ["1", "3"],
  );
  assert.deepEqual(
    filterCheckRuns(runs, { source: "test-suite", outcome: "skipped" }).map((r) => r.id),
    ["4"],
  );
});

test("buildCheckRunQueryString omits empty filters and clamps pagination", () => {
  assert.equal(
    buildCheckRunQueryString({
      source: "test-suite",
      outcome: "failed",
      endpointId: "507f1f77bcf86cd799439011",
      page: 2,
      limit: 25,
    }),
    "source=test-suite&outcome=failed&endpointId=507f1f77bcf86cd799439011&page=2&limit=25",
  );
  assert.equal(
    buildCheckRunQueryString({ source: "", outcome: "", page: 0, limit: 500 }),
    "page=1&limit=100",
  );
});

test("normalizeCheckRunPageResponse and computePageRange handle normal and empty responses", () => {
  const page = normalizeCheckRunPageResponse({
    checkRuns: [{ id: "1" }, { id: "2" }],
    total: 32,
    page: 2,
    limit: 15,
    totalPages: 3,
  });
  assert.deepEqual(page, {
    checkRuns: [{ id: "1" }, { id: "2" }],
    total: 32,
    page: 2,
    limit: 15,
    totalPages: 3,
  });
  assert.deepEqual(
    computePageRange({ total: 32, page: 2, limit: 15, count: 15 }),
    { start: 16, end: 30 },
  );
  assert.deepEqual(
    computePageRange({ total: 32, page: 3, limit: 15, count: 2 }),
    { start: 31, end: 32 },
  );
  assert.deepEqual(
    computePageRange({ total: 0, page: 1, limit: 15, count: 0 }),
    { start: 0, end: 0 },
  );

  const fallback = normalizeCheckRunPageResponse({}, 1, 15);
  assert.deepEqual(fallback, {
    checkRuns: [],
    total: 0,
    page: 1,
    limit: 15,
    totalPages: 1,
  });
});
