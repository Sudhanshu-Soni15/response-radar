import { useEffect, useState } from "react";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { PageHeader } from "../../components/ui/PageHeader";
import { fetchPerformanceBundle } from "./api";
import { PerformanceChart } from "./components/PerformanceChart";
import { PerformanceEndpoint } from "./components/PerformanceEndpoint";
import { PerformanceStat } from "./components/PerformanceStat";

export function PerformancePage() {
  const [contracts, setContracts] = useState([]);
  const [suites, setSuites] = useState([]);
  const [filters, setFilters] = useState({
    contractId: "",
    suiteId: "",
    slowThresholdMs: 1000,
    regressionPercent: 50,
  });
  const [contractFilter, setContractFilter] = useState("");
  const [suiteFilter, setSuiteFilter] = useState("");
  const [slowThresholdDraft, setSlowThresholdDraft] = useState("1000");
  const [regressionDraft, setRegressionDraft] = useState("50");
  const [refreshKey, setRefreshKey] = useState(0);
  const [analytics, setAnalytics] = useState(null);
  const [measurements, setMeasurements] = useState(null);
  const [loading, setLoading] = useState(true);
  const [databaseUnavailable, setDatabaseUnavailable] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    fetchPerformanceBundle(filters)
      .then(([historyData, analyticsData, contractData, suiteData]) => {
        if (!active) return;
        if (
          !Array.isArray(historyData.measurements) ||
          !Array.isArray(analyticsData.endpoints) ||
          !Array.isArray(contractData.contracts) ||
          !Array.isArray(suiteData.suites)
        ) {
          throw new Error(
            "The performance API returned an unexpected data shape.",
          );
        }
        setMeasurements(historyData.measurements);
        setAnalytics(analyticsData);
        setContracts(contractData.contracts);
        setSuites(suiteData.suites);
        setError("");
        setDatabaseUnavailable(false);
      })
      .catch((requestError) => {
        if (!active) return;
        setAnalytics(null);
        setMeasurements(null);
        setDatabaseUnavailable(requestError.status === 503);
        setError(
          requestError.status === 503
            ? "Performance history is unavailable while Atlas is disconnected. Reconnect the database in Settings, then refresh."
            : requestError instanceof TypeError
              ? "The backend could not be reached. Check that ResponseRadar's server is running, then refresh."
              : requestError.message || "Performance data could not be loaded.",
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [filters, refreshKey]);

  const beginRefresh = () => {
    setLoading(true);
    setError("");
    setDatabaseUnavailable(false);
    setAnalytics(null);
    setMeasurements(null);
    setRefreshKey((current) => current + 1);
  };

  const applyFilters = (event) => {
    event.preventDefault();
    setLoading(true);
    setError("");
    setDatabaseUnavailable(false);
    setAnalytics(null);
    setMeasurements(null);
    setFilters({
      contractId: contractFilter,
      suiteId: suiteFilter,
      slowThresholdMs: Number(slowThresholdDraft),
      regressionPercent: Number(regressionDraft),
    });
    setRefreshKey((current) => current + 1);
  };

  const endpoints = analytics?.endpoints || [];
  const chartMeasurements = (measurements || []).filter(
    (item) =>
      Number.isFinite(item.responseTimeMs) &&
      item.responseTimeMs >= 0 &&
      Number.isInteger(item.httpStatus) &&
      item.httpStatus >= 100 &&
      item.httpStatus <= 599 &&
      Number.isFinite(Date.parse(item.timestamp)),
  );
  const totalSamples = endpoints.reduce(
    (sum, endpoint) => sum + endpoint.sampleCount,
    0,
  );
  const meanLatency =
    totalSamples > 0
      ? endpoints.reduce(
          (sum, endpoint) =>
            sum + (endpoint.meanResponseTimeMs || 0) * endpoint.sampleCount,
          0,
        ) / totalSamples
      : null;
  const slowCount = endpoints.filter(
    (endpoint) => endpoint.recentWindow?.status === "slow",
  ).length;
  const regressionCount = endpoints.filter(
    (endpoint) => endpoint.regression?.status === "regression",
  ).length;
  const insufficientCount = endpoints.filter(
    (endpoint) => endpoint.regression?.status === "insufficient_data",
  ).length;

  return (
    <>
      <PageHeader
        eyebrow="PERFORMANCE MONITORING"
        title="Performance regression dashboard"
        text="Review persisted API response times and possible changes across Test Suite runs."
        action={
          <Button onClick={beginRefresh}>
            {loading ? "Refreshing…" : "Refresh data"}
          </Button>
        }
      />
      <div className="mb-5 rounded-lg border border-sky-100 bg-sky-50 px-4 py-3 text-xs leading-5 text-sky-800">
        Regression flags indicate possible performance degradation, not
        definitive proof of a problem. They are based on the recent and
        reference sample windows shown below.
      </div>

      <Card className="mb-6 p-4 sm:p-5">
        <form
          onSubmit={applyFilters}
          className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5 xl:items-end"
        >
          <label className="block text-xs font-semibold text-slate-600">
            Contract
            <select
              value={contractFilter}
              onChange={(event) => setContractFilter(event.target.value)}
              className="mt-1.5 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-700"
            >
              <option value="">All contracts</option>
              {contracts.map((contract) => (
                <option key={contract.id} value={contract.id}>
                  {contract.name} · {contract.id}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs font-semibold text-slate-600">
            Test Suite
            <select
              value={suiteFilter}
              onChange={(event) => setSuiteFilter(event.target.value)}
              className="mt-1.5 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-700"
            >
              <option value="">All suites</option>
              {suites.map((suite) => (
                <option key={suite.id} value={suite.id}>
                  {suite.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs font-semibold text-slate-600">
            Slow threshold (ms)
            <input
              type="number"
              min="1"
              max="60000"
              step="1"
              required
              value={slowThresholdDraft}
              onChange={(event) => setSlowThresholdDraft(event.target.value)}
              className="mt-1.5 block w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm text-slate-700"
            />
          </label>
          <label className="block text-xs font-semibold text-slate-600">
            Regression threshold (%)
            <input
              type="number"
              min="1"
              max="1000"
              step="1"
              required
              value={regressionDraft}
              onChange={(event) => setRegressionDraft(event.target.value)}
              className="mt-1.5 block w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm text-slate-700"
            />
          </label>
          <button
            type="submit"
            disabled={loading}
            className="rounded-lg bg-gradient-to-r from-teal-600 to-sky-600 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-60"
          >
            Apply filters
          </button>
        </form>
        <p className="mt-3 text-[11px] text-slate-400">
          Analysis uses the newest 500 matching endpoint records at most.
          Filters and thresholds are applied when you submit.
        </p>
      </Card>

      {error && (
        <div
          role="alert"
          className={`mb-5 rounded-lg border px-4 py-3 text-xs ${databaseUnavailable ? "border-amber-200 bg-amber-50 text-amber-800" : "border-rose-200 bg-rose-50 text-rose-700"}`}
        >
          {error}
        </div>
      )}

      {loading ? (
        <Card className="p-10 text-center text-sm text-slate-500">
          Loading persisted performance history…
        </Card>
      ) : !databaseUnavailable && !error && analytics && measurements ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            <PerformanceStat
              label="Endpoints analyzed"
              value={endpoints.length}
              note={`${totalSamples} valid HTTP samples`}
            />
            <PerformanceStat
              label="Mean HTTP latency"
              value={
                meanLatency === null ? "—" : `${meanLatency.toFixed(1)} ms`
              }
              note={`${chartMeasurements.length} response measurements`}
            />
            <PerformanceStat
              label="Slow endpoints"
              value={slowCount}
              note={`Recent median ≥ ${filters.slowThresholdMs} ms`}
              tone="rose"
            />
            <PerformanceStat
              label="Possible regressions"
              value={regressionCount}
              note={`Recent median ≥ ${filters.regressionPercent}% above reference`}
              tone="amber"
            />
            <PerformanceStat
              label="Insufficient history"
              value={insufficientCount}
              note="Need 3 samples in both windows"
              tone="slate"
            />
          </div>

          {analytics.measurementCount === 0 ? (
            <Card className="mt-6 p-8 text-center">
              <h2 className="font-bold text-[#1c3951]">
                No performance history yet
              </h2>
              <p className="mt-2 text-sm text-slate-500">
                Run a saved Test Suite to record actual endpoint measurements.
                Nothing is simulated here.
              </p>
            </Card>
          ) : (
            <>
              <PerformanceChart measurements={chartMeasurements} />
              <section className="mt-7">
                <div className="mb-3">
                  <h2 className="font-bold text-[#1c3951]">
                    Contract performance
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">
                    Statistics use HTTP responses only. Failed requests without
                    an HTTP response are counted separately.
                  </p>
                </div>
                {!endpoints.length ? (
                  <Card className="p-6 text-sm text-slate-500">
                    No endpoint records match these filters.
                  </Card>
                ) : (
                  <div className="grid gap-4 xl:grid-cols-2">
                    {endpoints.map((endpoint) => (
                      <PerformanceEndpoint
                        key={
                          endpoint.contractId ||
                          `${endpoint.contractName}-${endpoint.url}`
                        }
                        endpoint={endpoint}
                      />
                    ))}
                  </div>
                )}
              </section>
            </>
          )}
        </>
      ) : !databaseUnavailable && !error ? (
        <Card className="p-8 text-center text-sm text-slate-500">
          Performance data is not available yet.
        </Card>
      ) : null}
    </>
  );
}
