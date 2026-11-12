import assert from "node:assert/strict";
import test from "node:test";
import { analyzePerformanceMeasurements } from "./performance-analytics.js";

function measurements(contractId, values, { url = "https://same.example/api", start = Date.parse("2026-01-01T00:00:00Z"), stepMs = 1000 } = {}) {
  return values.map((responseTimeMs, index) => ({
    contractId, contractName: `Contract ${contractId}`, url,
    timestamp: new Date(start + index * stepMs), responseTimeMs,
    httpStatus: 200, outcome: "passed", requestStatus: "passed",
  }));
}

test("analytics calculates mean, median, min, max, latest, and p95 from HTTP samples", () => {
  const rows = measurements("contract-a", [10, 20, 30, 40, 50]);
  const result = analyzePerformanceMeasurements(rows).endpoints[0];
  assert.equal(result.sampleCount, 5);
  assert.equal(result.latestResponseTimeMs, 50);
  assert.equal(result.minResponseTimeMs, 10);
  assert.equal(result.maxResponseTimeMs, 50);
  assert.equal(result.meanResponseTimeMs, 30);
  assert.equal(result.medianResponseTimeMs, 30);
  assert.equal(result.p95ResponseTimeMs, 50);
  assert.equal(result.p95Available, true);
});

test("p95 is unavailable with fewer than five valid HTTP samples", () => {
  const result = analyzePerformanceMeasurements(measurements("contract-a", [8, 12, 20, 40])).endpoints[0];
  assert.equal(result.sampleCount, 4);
  assert.equal(result.p95ResponseTimeMs, null);
  assert.equal(result.p95Available, false);
  assert.equal(result.status, "insufficient_data");
});

test("slow status uses the recent-window median and returns its threshold", () => {
  const rows = measurements("contract-a", [100, 100, 100, 100, 1200, 1400]);
  const result = analyzePerformanceMeasurements(rows, { slowThresholdMs: 1000 }).endpoints[0];
  assert.equal(result.recentWindow.medianResponseTimeMs, 100);
  assert.equal(result.recentWindow.status, "normal");
  const slow = analyzePerformanceMeasurements(measurements("contract-b", [1200, 1300, 1400]), { slowThresholdMs: 1000 }).endpoints[0];
  assert.equal(slow.recentWindow.medianResponseTimeMs, 1300);
  assert.equal(slow.recentWindow.slowThresholdMs, 1000);
  assert.equal(slow.status, "slow");
});

test("regression compares recent and preceding five-sample medians", () => {
  const rows = [
    ...measurements("contract-a", [100, 100, 100, 100, 100], { start: Date.parse("2026-01-01T00:00:00Z") }),
    ...measurements("contract-a", [160, 160, 160, 160, 160], { start: Date.parse("2026-01-02T00:00:00Z") }),
  ];
  const result = analyzePerformanceMeasurements(rows, { regressionPercent: 50 }).endpoints[0];
  assert.equal(result.regression.recentSampleCount, 5);
  assert.equal(result.regression.referenceSampleCount, 5);
  assert.equal(result.regression.increasePercent, 60);
  assert.equal(result.regression.status, "regression");
  assert.equal(result.status, "regression");
});

test("regression reports insufficient data unless both windows have three samples", () => {
  const rows = [
    ...measurements("contract-a", [100, 100, 100], { start: Date.parse("2026-01-01T00:00:00Z") }),
    ...measurements("contract-a", [200, 200, 200, 200, 200], { start: Date.parse("2026-01-02T00:00:00Z") }),
  ];
  const result = analyzePerformanceMeasurements(rows).endpoints[0];
  assert.equal(result.regression.recentSampleCount, 5);
  assert.equal(result.regression.referenceSampleCount, 3);
  assert.equal(result.regression.status, "regression");

  const insufficient = analyzePerformanceMeasurements(measurements("contract-b", [100, 100, 100, 200, 200, 200, 200])).endpoints[0];
  assert.equal(insufficient.regression.status, "insufficient_data");
  assert.equal(insufficient.status, "insufficient_data");
});

test("contracts sharing a URL remain separate analytics groups", () => {
  const rows = [
    ...measurements("contract-a", [100, 200]),
    ...measurements("contract-b", [300, 400]),
  ];
  const result = analyzePerformanceMeasurements(rows);
  assert.equal(result.endpoints.length, 2);
  assert.deepEqual(result.endpoints.map((entry) => entry.contractId), ["contract-a", "contract-b"]);
  assert.deepEqual(result.endpoints.map((entry) => entry.sampleCount), [2, 2]);
});

test("failed requests and missing HTTP measurements never enter latency statistics", () => {
  const rows = [
    ...measurements("contract-a", [10, 20, 30]),
    { contractId: "contract-a", responseTimeMs: 999, httpStatus: null, requestStatus: "failed", outcome: "failed" },
    { contractId: "contract-a", responseTimeMs: null, httpStatus: 200, requestStatus: "passed", outcome: "passed" },
    { contractId: "contract-a", responseTimeMs: 40, httpStatus: null, requestStatus: "skipped", outcome: "skipped" },
  ];
  const result = analyzePerformanceMeasurements(rows).endpoints[0];
  assert.equal(result.sampleCount, 3);
  assert.equal(result.meanResponseTimeMs, 20);
  assert.equal(result.failedBeforeHttpResponseCount, 1);
  assert.equal(result.excludedMeasurementCount, 2);
});

test("distinct identity fallback does not group legacy records by URL alone", () => {
  const rows = [
    { ...measurements("missing", [10])[0], contractId: null, suiteId: "suite-a", contractName: "First" },
    { ...measurements("missing", [20])[0], contractId: null, suiteId: "suite-a", contractName: "Second" },
  ];
  assert.equal(analyzePerformanceMeasurements(rows).endpoints.length, 2);
});
