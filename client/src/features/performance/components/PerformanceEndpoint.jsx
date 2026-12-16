import { Card } from "../../../components/ui/Card";

function PerformanceMetric({ label, value }) {
  return (
    <div>
      <span className="block text-[10px] font-semibold text-slate-400">
        {label}
      </span>
      <strong className="mt-1 block break-words text-sm text-slate-700">
        {value}
      </strong>
    </div>
  );
}

export function PerformanceEndpoint({ endpoint }) {
  const badgeStyles = {
    slow: "bg-rose-100 text-rose-700",
    regression: "bg-amber-100 text-amber-700",
    insufficient_data: "bg-slate-100 text-slate-600",
    normal: "bg-teal-100 text-teal-700",
  };
  const status = endpoint.status || "insufficient_data";
  const statusLabel =
    status === "regression"
      ? "Possible regression"
      : status.replaceAll("_", " ");
  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="break-words font-bold text-[#1c3951]">
            {endpoint.contractName || "Unnamed contract"}
          </h3>
          <p className="mt-1 break-all text-[11px] text-slate-400">
            {endpoint.url || "URL unavailable"}
          </p>
          <p className="mt-1 text-[10px] text-slate-400">
            Contract ID: {endpoint.contractId || "Unavailable"}
          </p>
        </div>
        <span
          className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold capitalize ${badgeStyles[status] || badgeStyles.insufficient_data}`}
        >
          {statusLabel}
        </span>
      </div>
      <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <PerformanceMetric label="Samples" value={endpoint.sampleCount} />
        <PerformanceMetric
          label="Latest"
          value={
            endpoint.latestResponseTimeMs === null
              ? "—"
              : `${endpoint.latestResponseTimeMs} ms`
          }
        />
        <PerformanceMetric
          label="Mean / median"
          value={
            endpoint.meanResponseTimeMs === null
              ? "—"
              : `${endpoint.meanResponseTimeMs} / ${endpoint.medianResponseTimeMs} ms`
          }
        />
        <PerformanceMetric
          label="p95"
          value={
            !endpoint.p95Available
              ? "Unavailable"
              : `${endpoint.p95ResponseTimeMs} ms`
          }
        />
      </div>
      <div className="mt-4 rounded-lg bg-slate-50 px-3 py-3 text-[11px] leading-5 text-slate-600">
        <p>
          Recent median:{" "}
          {endpoint.recentWindow?.medianResponseTimeMs === null
            ? "Unavailable"
            : `${endpoint.recentWindow?.medianResponseTimeMs} ms`}{" "}
          across {endpoint.recentWindow?.sampleCount ?? 0} of 5 samples · slow
          at {endpoint.recentWindow?.slowThresholdMs ?? "—"} ms.
        </p>
        <p className="mt-1">
          Regression:{" "}
          {endpoint.regression?.status === "regression"
            ? `${endpoint.regression.increasePercent}% above reference`
            : endpoint.regression?.status === "no_regression"
              ? "not detected"
              : "insufficient data"}
          ; {endpoint.regression?.recentSampleCount ?? 0}/5 recent and{" "}
          {endpoint.regression?.referenceSampleCount ?? 0}/5 reference samples.
        </p>
        <p className="mt-1">
          {endpoint.failedBeforeHttpResponseCount || 0} failed before HTTP
          response · {endpoint.excludedMeasurementCount || 0} incomplete or
          excluded measurements.
        </p>
        {endpoint.latestTimestamp && (
          <p className="mt-1 text-slate-400">
            Latest sample: {new Date(endpoint.latestTimestamp).toLocaleString()}
          </p>
        )}
      </div>
    </Card>
  );
}
