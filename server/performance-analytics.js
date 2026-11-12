const WINDOW_SIZE = 5;
const MIN_WINDOW_SAMPLES = 3;

function numericTimestamp(value) {
  if (value instanceof Date) return value.getTime();
  if (typeof value === "number") return value;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function roundMs(value) {
  return value === null ? null : Math.round(value * 100) / 100;
}

function contractIdentity(measurement) {
  if (measurement.contractId !== null && measurement.contractId !== undefined && String(measurement.contractId).trim()) {
    return `id:${String(measurement.contractId)}`;
  }
  // Legacy measurements without an ID are kept separate by all remaining
  // contract context; URL alone is not an identity key.
  return `legacy:${JSON.stringify([
    measurement.suiteId ?? null,
    measurement.contractName ?? null,
    measurement.url ?? null,
  ])}`;
}

function hasHttpStatus(value) {
  return Number.isInteger(value) && value >= 100 && value <= 599;
}

function isValidLatency(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function percentile95(values) {
  if (values.length < 5) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.ceil(sorted.length * 0.95) - 1];
}

/** Summarize persisted endpoint measurements without treating failed requests as HTTP latency. */
export function analyzePerformanceMeasurements(measurements, {
  limit = 100,
  slowThresholdMs = 1000,
  regressionPercent = 50,
} = {}) {
  const groups = new Map();
  for (const measurement of Array.isArray(measurements) ? measurements : []) {
    const key = contractIdentity(measurement);
    if (!groups.has(key)) {
      groups.set(key, {
        contractId: measurement.contractId ?? null,
        contractName: measurement.contractName ?? null,
        url: measurement.url ?? null,
        measurements: [],
        failedBeforeHttpResponseCount: 0,
        excludedMeasurementCount: 0,
      });
    }
    const group = groups.get(key);
    if (isValidLatency(measurement.responseTimeMs) && hasHttpStatus(measurement.httpStatus)) {
      group.measurements.push({
        timestamp: measurement.timestamp ?? null,
        timestampMs: numericTimestamp(measurement.timestamp),
        responseTimeMs: measurement.responseTimeMs,
      });
    } else if (!hasHttpStatus(measurement.httpStatus) &&
      (measurement.requestStatus === "failed" || measurement.outcome === "failed" || measurement.status === "failed")) {
      group.failedBeforeHttpResponseCount += 1;
    } else {
      group.excludedMeasurementCount += 1;
    }
  }

  const endpoints = [...groups.values()].map((group) => {
    group.measurements.sort((a, b) => b.timestampMs - a.timestampMs);
    const latencies = group.measurements.map((measurement) => measurement.responseTimeMs);
    const recent = group.measurements.slice(0, WINDOW_SIZE).map((measurement) => measurement.responseTimeMs);
    const reference = group.measurements.slice(WINDOW_SIZE, WINDOW_SIZE * 2).map((measurement) => measurement.responseTimeMs);
    const recentMedian = median(recent);
    const referenceMedian = median(reference);

    let regressionStatus = "insufficient_data";
    let increasePercent = null;
    let regressionReason = "At least three valid HTTP samples are required in each five-sample window.";
    if (recent.length >= MIN_WINDOW_SAMPLES && reference.length >= MIN_WINDOW_SAMPLES) {
      if (referenceMedian === 0) {
        regressionReason = "The reference median is zero, so a percentage increase cannot be calculated.";
      } else {
        increasePercent = ((recentMedian - referenceMedian) / referenceMedian) * 100;
        regressionStatus = increasePercent >= regressionPercent ? "regression" : "no_regression";
        regressionReason = regressionStatus === "regression"
          ? `Recent median is ${roundMs(increasePercent)}% above the reference median.`
          : `Recent median is below the ${regressionPercent}% regression threshold.`;
      }
    }

    const slowStatus = recentMedian === null
      ? "insufficient_data"
      : recentMedian >= slowThresholdMs ? "slow" : "normal";
    const status = slowStatus === "slow" ? "slow"
      : regressionStatus === "regression" ? "regression"
        : latencies.length === 0 || regressionStatus === "insufficient_data" ? "insufficient_data" : "normal";

    const sortedLatencies = [...latencies].sort((a, b) => a - b);
    const latest = group.measurements[0] ?? null;
    return {
      contractId: group.contractId,
      contractName: group.contractName,
      url: group.url,
      sampleCount: latencies.length,
      failedBeforeHttpResponseCount: group.failedBeforeHttpResponseCount,
      excludedMeasurementCount: group.excludedMeasurementCount,
      latestTimestamp: latest?.timestamp ?? null,
      latestResponseTimeMs: latest?.responseTimeMs ?? null,
      minResponseTimeMs: sortedLatencies.length ? sortedLatencies[0] : null,
      maxResponseTimeMs: sortedLatencies.length ? sortedLatencies.at(-1) : null,
      meanResponseTimeMs: latencies.length ? roundMs(latencies.reduce((sum, value) => sum + value, 0) / latencies.length) : null,
      medianResponseTimeMs: roundMs(median(latencies)),
      p95ResponseTimeMs: percentile95(latencies),
      p95Available: latencies.length >= 5,
      recentWindow: {
        size: WINDOW_SIZE,
        sampleCount: recent.length,
        medianResponseTimeMs: roundMs(recentMedian),
        slowThresholdMs,
        status: slowStatus,
      },
      regression: {
        recentWindowSize: WINDOW_SIZE,
        referenceWindowSize: WINDOW_SIZE,
        minimumSamplesPerWindow: MIN_WINDOW_SAMPLES,
        recentSampleCount: recent.length,
        referenceSampleCount: reference.length,
        recentMedianMs: roundMs(recentMedian),
        referenceMedianMs: roundMs(referenceMedian),
        thresholdPercent: regressionPercent,
        increasePercent: roundMs(increasePercent),
        status: regressionStatus,
        reason: regressionReason,
      },
      status,
      analysisLimit: limit,
    };
  });

  endpoints.sort((a, b) => String(a.contractName ?? "").localeCompare(String(b.contractName ?? "")) ||
    String(a.contractId ?? "").localeCompare(String(b.contractId ?? "")) || String(a.url ?? "").localeCompare(String(b.url ?? "")));
  return {
    measurementCount: Array.isArray(measurements) ? measurements.length : 0,
    analysisLimit: limit,
    limitScope: "Most recent matching endpoint records across all contracts before grouping.",
    slowThresholdMs,
    regressionPercent,
    endpoints,
  };
}
