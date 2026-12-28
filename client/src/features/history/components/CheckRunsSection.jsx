import { useEffect, useRef, useState } from "react";
import { formatDate } from "../../../utils/formatters";
import {
  OUTCOME_OPTIONS,
  SOURCE_OPTIONS,
  computePageRange,
  formatBaselineReference,
  formatByteSize,
  formatDurationMs,
  formatEndpointShortId,
  formatOperationLabel,
  formatSourceLabel,
  getOutcomeDisplay,
} from "../checkRuns";
import { fetchCheckRunDetailApi, fetchCheckRunsApi } from "../checkRunsApi";

const PAGE_SIZE = 15;

function StatusPill({ status }) {
  const meta = getOutcomeDisplay(status);
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-[3px] border px-2 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-[0.04em] ${meta.badgeClass}`}
    >
      <span aria-hidden="true">{meta.symbol}</span>
      <span>{meta.label}</span>
    </span>
  );
}

function HttpStatusBadge({ status }) {
  if (typeof status !== "number") {
    return <span className="font-mono text-[12px] text-[#68716B]">—</span>;
  }
  const ok = status >= 200 && status < 300;
  return (
    <span
      className={`inline-block rounded-[3px] border px-1.5 py-0.5 font-mono text-[11.5px] font-semibold tabular-nums ${
        ok
          ? "border-emerald-300 bg-emerald-50 text-emerald-800"
          : "border-[#B84531]/40 bg-[#F2765B]/15 text-[#8F2916]"
      }`}
    >
      {status}
    </span>
  );
}

function CheckRunDetailModal({
  run,
  loading,
  error,
  onClose,
}) {
  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const changes = Array.isArray(run?.structuralChanges?.changes)
    ? run.structuralChanges.changes
    : [];
  const omittedChanges = Number(run?.structuralChanges?.omittedCount || 0);
  const issues = Array.isArray(run?.validationIssues) ? run.validationIssues : [];
  const hasRulesSnapshot =
    run?.validationRulesSnapshot !== null &&
    run?.validationRulesSnapshot !== undefined;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="check-run-detail-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#17211F]/65 p-3 sm:p-6"
      onMouseDown={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-[6px] border border-[var(--rr-border)] bg-[var(--rr-surface)] shadow-2xl"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[var(--rr-border)] bg-[var(--rr-graphite)] px-5 py-4 text-[var(--rr-surface)]">
          <div className="min-w-0">
            <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--rr-radar-lime)]">
              Read-only check run evidence
            </p>
            <h3
              id="check-run-detail-title"
              className="mt-1 truncate text-[18px] font-semibold leading-tight"
            >
              {run?.endpointName || "Check run"}
            </h3>
            {run?.id && (
              <p className="mt-1 font-mono text-[11.5px] text-[#C7CEC9]">
                ID: {run.id}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close check run details"
            className="rounded-[4px] border border-[#3B4743] px-2.5 py-1 font-mono text-[13px] text-[#E3E7E3] transition hover:border-[var(--rr-radar-lime)] hover:text-[var(--rr-radar-lime)]"
          >
            Close
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {loading && (
            <p className="rounded-[4px] border border-[var(--rr-border)] bg-[var(--rr-signal-paper)] px-3 py-2 font-mono text-[12px] text-[#4E5751]">
              Refreshing immutable snapshot…
            </p>
          )}
          {error && (
            <p
              role="alert"
              className="rounded-[4px] border border-[#B84531]/40 bg-[#F2765B]/15 px-3 py-2 text-[13px] text-[#8F2916]"
            >
              {error}
            </p>
          )}

          {run && (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <StatusPill status={run.outcome} />
                <span className="rounded-[3px] border border-[var(--rr-border)] bg-[var(--rr-signal-paper)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--rr-graphite)]">
                  {formatSourceLabel(run.source)} · {formatOperationLabel(run.operation)}
                </span>
                <HttpStatusBadge status={run.httpStatus} />
                <span className="rounded-[3px] border border-[var(--rr-border)] bg-[var(--rr-signal-paper)] px-2 py-0.5 font-mono text-[11px] text-[#4E5751]">
                  Baseline: {formatBaselineReference(run)}
                </span>
                {run.truncated && (
                  <span className="rounded-[3px] border border-amber-300 bg-amber-50 px-2 py-0.5 font-mono text-[11px] font-semibold uppercase text-amber-800">
                    Truncated for storage limit
                  </span>
                )}
              </div>

              {(run.requestError || run.reason) && (
                <div
                  className={`rounded-[4px] border px-3.5 py-2.5 text-[13px] leading-[1.45] ${
                    run.requestError
                      ? "border-rose-300 bg-rose-50 text-rose-900"
                      : "border-[var(--rr-border)] bg-[var(--rr-signal-paper)] text-[#3C4540]"
                  }`}
                >
                  <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.05em]">
                    {run.requestError ? "Request error" : "Status note"}
                  </p>
                  <p className="mt-1">{run.requestError || run.reason}</p>
                </div>
              )}

              <section className="rounded-[4px] border border-[var(--rr-border)] bg-[var(--rr-signal-paper)]/55 p-3.5">
                <h4 className="font-mono text-[11.5px] font-semibold uppercase tracking-[0.06em] text-[#4E5751]">
                  Request & Response Metadata
                </h4>
                <dl className="mt-2.5 grid grid-cols-1 gap-x-4 gap-y-2.5 text-[13px] sm:grid-cols-2">
                  <div>
                    <dt className="font-mono text-[11px] uppercase text-[#68716B]">
                      Endpoint ID
                    </dt>
                    <dd className="mt-0.5 break-all font-mono text-[12px] text-[var(--rr-graphite)]">
                      {run.endpointId}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-mono text-[11px] uppercase text-[#68716B]">
                      Executed At
                    </dt>
                    <dd className="mt-0.5 font-mono text-[12px] text-[var(--rr-graphite)]">
                      {run.executedAt ? formatDate(run.executedAt) : "—"}
                    </dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="font-mono text-[11px] uppercase text-[#68716B]">
                      Sanitized Request URL
                    </dt>
                    <dd className="mt-0.5 break-all font-mono text-[12px] text-[var(--rr-graphite)]">
                      <span className="mr-2 rounded-[3px] bg-[var(--rr-graphite)] px-1.5 py-0.5 text-[10.5px] font-semibold text-[var(--rr-radar-lime)]">
                        {run.method || "GET"}
                      </span>
                      {run.requestUrl || "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-mono text-[11px] uppercase text-[#68716B]">
                      Content Type
                    </dt>
                    <dd className="mt-0.5 font-mono text-[12px] text-[var(--rr-graphite)]">
                      {run.contentType || "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-mono text-[11px] uppercase text-[#68716B]">
                      Body Kind
                    </dt>
                    <dd className="mt-0.5 font-mono text-[12px] text-[var(--rr-graphite)]">
                      {run.bodyKind || "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-mono text-[11px] uppercase text-[#68716B]">
                      Duration
                    </dt>
                    <dd className="mt-0.5 font-mono text-[12px] tabular-nums text-[var(--rr-graphite)]">
                      {formatDurationMs(run.responseTimeMs)}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-mono text-[11px] uppercase text-[#68716B]">
                      Response Size
                    </dt>
                    <dd className="mt-0.5 font-mono text-[12px] tabular-nums text-[var(--rr-graphite)]">
                      {formatByteSize(run.responseSizeBytes)}
                    </dd>
                  </div>
                  {run.suiteRunId && (
                    <div className="sm:col-span-2">
                      <dt className="font-mono text-[11px] uppercase text-[#68716B]">
                        Suite Run ID
                      </dt>
                      <dd className="mt-0.5 break-all font-mono text-[12px] text-[var(--rr-graphite)]">
                        {run.suiteRunId}
                      </dd>
                    </div>
                  )}
                </dl>
                <p className="mt-3 border-t border-[var(--rr-border)] pt-2 text-[12px] text-[#68716B]">
                  Raw response bodies, cookies, and authentication headers are never stored in CheckRun evidence.
                </p>
              </section>

              <section className="rounded-[4px] border border-[var(--rr-border)] p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-mono text-[11.5px] font-semibold uppercase tracking-[0.06em] text-[#4E5751]">
                    Structural Comparison
                  </h4>
                  <StatusPill status={run.structuralStatus} />
                </div>
                <div className="mt-2.5 grid grid-cols-1 gap-2 text-[12.5px] sm:grid-cols-2">
                  <p>
                    <span className="font-mono text-[11px] uppercase text-[#68716B]">
                      Baseline Ref:{" "}
                    </span>
                    <span className="font-mono font-medium text-[var(--rr-graphite)]">
                      {formatBaselineReference(run)}
                    </span>
                  </p>
                  {run.baselineVersionId && (
                    <p className="break-all">
                      <span className="font-mono text-[11px] uppercase text-[#68716B]">
                        Version ID:{" "}
                      </span>
                      <span className="font-mono text-[11.5px] text-[var(--rr-graphite)]">
                        {run.baselineVersionId}
                      </span>
                    </p>
                  )}
                </div>
                {run.structuralSkipReason && (
                  <p className="mt-2 text-[12.5px] text-[#4E5751]">
                    {run.structuralSkipReason}
                  </p>
                )}
                {run.structuralSummary && (
                  <div className="mt-2.5 flex flex-wrap gap-3 font-mono text-[12px] tabular-nums text-[var(--rr-graphite)]">
                    <span>Total: {run.structuralSummary.total}</span>
                    <span>Added: {run.structuralSummary.added}</span>
                    <span>Removed: {run.structuralSummary.removed}</span>
                    <span>Type changed: {run.structuralSummary.typeChanged}</span>
                    <span className={run.structuralSummary.breaking > 0 ? "font-semibold text-[#B84531]" : ""}>
                      Breaking: {run.structuralSummary.breaking}
                    </span>
                  </div>
                )}
                {changes.length > 0 && (
                  <div className="mt-3 overflow-x-auto rounded-[4px] border border-[var(--rr-border)]">
                    <table className="w-full min-w-[460px] text-left text-[12.5px]">
                      <thead className="bg-[var(--rr-signal-paper)] font-mono text-[10.5px] uppercase text-[#4E5751]">
                        <tr>
                          <th className="px-2.5 py-2">Path</th>
                          <th className="px-2.5 py-2">Change</th>
                          <th className="px-2.5 py-2">Severity</th>
                          <th className="px-2.5 py-2">Message</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--rr-border)] bg-[var(--rr-surface)]">
                        {changes.map((change, idx) => (
                          <tr key={`${change.path}-${idx}`}>
                            <td className="px-2.5 py-2 font-mono text-[11.5px] text-[var(--rr-graphite)]">
                              {change.path || "(root)"}
                            </td>
                            <td className="px-2.5 py-2 font-mono text-[11.5px]">
                              {change.kind}
                            </td>
                            <td className="px-2.5 py-2 font-mono text-[11px] uppercase">
                              <span
                                className={
                                  change.severity === "breaking"
                                    ? "font-semibold text-[#B84531]"
                                    : "text-[#4E5751]"
                                }
                              >
                                {change.severity}
                              </span>
                            </td>
                            <td className="px-2.5 py-2 text-[#3C4540]">
                              {change.message || "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                {omittedChanges > 0 && (
                  <p className="mt-2 font-mono text-[11.5px] text-amber-800">
                    {omittedChanges} additional structural change{omittedChanges === 1 ? "" : "s"} omitted for storage bounds.
                  </p>
                )}
              </section>

              <section className="rounded-[4px] border border-[var(--rr-border)] p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-mono text-[11.5px] font-semibold uppercase tracking-[0.06em] text-[#4E5751]">
                    Contract Validation
                  </h4>
                  <div className="flex items-center gap-2">
                    {run.validationRulesRedacted && (
                      <span className="rounded-[3px] border border-amber-300 bg-amber-50 px-2 py-0.5 font-mono text-[10.5px] font-semibold uppercase text-amber-800">
                        Rules redacted
                      </span>
                    )}
                    <StatusPill status={run.validationStatus} />
                  </div>
                </div>
                <p className="mt-2 text-[12.5px] text-[#4E5751]">
                  Rules configured:{" "}
                  <strong className="text-[var(--rr-graphite)]">
                    {run.validationConfigured === true
                      ? "Yes"
                      : run.validationConfigured === false
                        ? "No"
                        : "Not evaluated"}
                  </strong>
                </p>
                {run.validationSkipReason && (
                  <p className="mt-1.5 text-[12.5px] text-[#4E5751]">
                    {run.validationSkipReason}
                  </p>
                )}
                {run.validationSummary && (
                  <div className="mt-2.5 flex flex-wrap gap-3 font-mono text-[12px] tabular-nums text-[var(--rr-graphite)]">
                    <span>Total: {run.validationSummary.total}</span>
                    <span>Passed: {run.validationSummary.passed}</span>
                    <span className={run.validationSummary.errors > 0 ? "font-semibold text-[#B84531]" : ""}>
                      Errors: {run.validationSummary.errors}
                    </span>
                    <span className={run.validationSummary.warnings > 0 ? "font-semibold text-amber-800" : ""}>
                      Warnings: {run.validationSummary.warnings}
                    </span>
                  </div>
                )}
                {issues.length > 0 && (
                  <div className="mt-3 overflow-x-auto rounded-[4px] border border-[var(--rr-border)]">
                    <table className="w-full min-w-[460px] text-left text-[12.5px]">
                      <thead className="bg-[var(--rr-signal-paper)] font-mono text-[10.5px] uppercase text-[#4E5751]">
                        <tr>
                          <th className="px-2.5 py-2">Path</th>
                          <th className="px-2.5 py-2">Rule</th>
                          <th className="px-2.5 py-2">Severity</th>
                          <th className="px-2.5 py-2">Details</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--rr-border)] bg-[var(--rr-surface)]">
                        {issues.map((issue, idx) => (
                          <tr key={`${issue.path}-${issue.rule}-${idx}`}>
                            <td className="px-2.5 py-2 font-mono text-[11.5px] text-[var(--rr-graphite)]">
                              {issue.path || "(root)"}
                            </td>
                            <td className="px-2.5 py-2 font-mono text-[11.5px]">
                              {issue.rule}
                            </td>
                            <td className="px-2.5 py-2 font-mono text-[11px] uppercase">
                              <span
                                className={
                                  issue.severity === "error"
                                    ? "font-semibold text-[#B84531]"
                                    : "text-amber-800"
                                }
                              >
                                {issue.severity}
                              </span>
                            </td>
                            <td className="px-2.5 py-2 text-[#3C4540]">
                              {issue.explanation || "—"}
                              {(issue.expected != null || issue.actual != null) && (
                                <p className="mt-0.5 font-mono text-[11px] text-[#68716B]">
                                  Expected: {issue.expected ?? "—"} · Actual: {issue.actual ?? "—"}
                                </p>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                {hasRulesSnapshot && (
                  <details className="mt-3 rounded-[4px] border border-[var(--rr-border)] bg-[#17211F] text-[#E8EBE5]">
                    <summary className="cursor-pointer px-3 py-2 font-mono text-[11.5px] font-medium uppercase tracking-[0.05em] text-[var(--rr-radar-lime)]">
                      Validation Rules Snapshot
                    </summary>
                    <pre className="max-h-60 overflow-auto border-t border-[#2E3A36] p-3 font-mono text-[12px] leading-[1.5]">
                      {JSON.stringify(run.validationRulesSnapshot, null, 2)}
                    </pre>
                  </details>
                )}
              </section>
            </>
          )}
        </div>

        <div className="flex justify-end border-t border-[var(--rr-border)] bg-[var(--rr-signal-paper)] px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] rounded-[4px] border border-[var(--rr-border)] bg-[var(--rr-surface)] px-4 text-[13px] font-semibold text-[var(--rr-graphite)] transition hover:border-[var(--rr-graphite)]"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

export function CheckRunsSection({ database }) {
  const isConnected = database === "Database Connected";
  const [sourceFilter, setSourceFilter] = useState("");
  const [outcomeFilter, setOutcomeFilter] = useState("");
  const [page, setPage] = useState(1);
  const [reloadNonce, setReloadNonce] = useState(0);

  const [runs, setRuns] = useState([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const [selectedRun, setSelectedRun] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");

  const listSeqRef = useRef(0);
  const detailSeqRef = useRef(0);

  useEffect(() => {
    if (!isConnected) return undefined;
    const seq = ++listSeqRef.current;
    let active = true;

    (async () => {
      try {
        const result = await fetchCheckRunsApi({
          source: sourceFilter,
          outcome: outcomeFilter,
          page,
          limit: PAGE_SIZE,
        });
        if (!active || seq !== listSeqRef.current) return;
        setRuns(result.checkRuns);
        setTotal(result.total);
        setTotalPages(result.totalPages);
        setError("");
      } catch (err) {
        if (!active || seq !== listSeqRef.current) return;
        setError(err?.message || "Check runs could not be loaded.");
      } finally {
        if (active && seq === listSeqRef.current) {
          setLoading(false);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [isConnected, sourceFilter, outcomeFilter, page, reloadNonce]);

  const handleSourceChange = (nextSource) => {
    if (nextSource === sourceFilter) return;
    setLoading(true);
    setError("");
    setSourceFilter(nextSource);
    setPage(1);
  };

  const handleOutcomeChange = (nextOutcome) => {
    if (nextOutcome === outcomeFilter) return;
    setLoading(true);
    setError("");
    setOutcomeFilter(nextOutcome);
    setPage(1);
  };

  const handlePageChange = (nextPage) => {
    if (nextPage < 1 || nextPage > totalPages || nextPage === page) return;
    setLoading(true);
    setError("");
    setPage(nextPage);
  };

  const handleRefresh = () => {
    if (!isConnected) return;
    setLoading(true);
    setError("");
    setReloadNonce((n) => n + 1);
  };

  const handleInspect = async (run) => {
    setSelectedRun(run);
    setDetailError("");
    setDetailLoading(true);
    const seq = ++detailSeqRef.current;
    try {
      const fresh = await fetchCheckRunDetailApi(run.id);
      if (seq !== detailSeqRef.current) return;
      setSelectedRun(fresh);
    } catch (err) {
      if (seq !== detailSeqRef.current) return;
      setDetailError(
        err?.message || "Latest snapshot could not be refreshed; showing list record.",
      );
    } finally {
      if (seq === detailSeqRef.current) {
        setDetailLoading(false);
      }
    }
  };

  const handleCloseDetail = () => {
    ++detailSeqRef.current;
    setSelectedRun(null);
    setDetailLoading(false);
    setDetailError("");
  };

  const { start, end } = computePageRange({
    total,
    page,
    limit: PAGE_SIZE,
    count: runs.length,
  });

  const hasFilters = Boolean(sourceFilter || outcomeFilter);

  return (
    <section
      aria-labelledby="check-runs-heading"
      className="mt-10 border-t border-[var(--rr-border)] pt-8"
    >
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="font-mono text-[11.5px] font-semibold uppercase tracking-[0.08em] text-[#4E5751]">
            History / Evidence
          </p>
          <h2
            id="check-runs-heading"
            className="mt-1 text-[22px] font-semibold tracking-[-0.015em] text-[var(--rr-graphite)]"
          >
            Check Runs
          </h2>
          <p className="mt-1 max-w-2xl text-[14px] leading-[1.5] text-[#555F59]">
            Immutable snapshots of Live API comparisons, contract validations, and
            Test Suite endpoint checks.
          </p>
        </div>

        {isConnected && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleRefresh}
              disabled={loading}
              className="min-h-[38px] rounded-[4px] border border-[var(--rr-border)] bg-[var(--rr-surface)] px-3.5 text-[13px] font-semibold text-[var(--rr-graphite)] transition hover:border-[var(--rr-graphite)] disabled:opacity-50"
            >
              {loading ? "Refreshing…" : "Refresh"}
            </button>
          </div>
        )}
      </div>

      {!isConnected ? (
        <div className="mt-5 rounded-[6px] border border-dashed border-[#BFC2B6] bg-[var(--rr-surface)] px-5 py-6 text-[14px] leading-[1.5] text-[#4E5751]">
          Check run evidence is stored exclusively in MongoDB Atlas. Connect the
          database to inspect historical Live API and Test Suite check runs.
        </div>
      ) : (
        <div className="mt-5 overflow-hidden rounded-[6px] border border-[var(--rr-border)] bg-[var(--rr-surface)]">
          <div className="flex flex-col gap-3 border-b border-[var(--rr-border)] bg-[var(--rr-signal-paper)] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div
              role="group"
              aria-label="Filter check runs by source"
              className="flex flex-wrap items-center gap-1.5"
            >
              {SOURCE_OPTIONS.map((option) => {
                const active = sourceFilter === option.value;
                return (
                  <button
                    key={option.label}
                    type="button"
                    onClick={() => handleSourceChange(option.value)}
                    aria-pressed={active}
                    className={`min-h-[34px] rounded-[4px] border px-3 text-[12.5px] font-semibold transition ${
                      active
                        ? "border-[var(--rr-graphite)] bg-[var(--rr-graphite)] text-[var(--rr-radar-lime)]"
                        : "border-[var(--rr-border)] bg-[var(--rr-surface)] text-[#4E5751] hover:border-[var(--rr-graphite)] hover:text-[var(--rr-graphite)]"
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>

            <label className="flex items-center gap-2 text-[12.5px] font-semibold text-[#4E5751]">
              <span>Outcome</span>
              <select
                value={outcomeFilter}
                onChange={(event) => handleOutcomeChange(event.target.value)}
                className="min-h-[34px] rounded-[4px] border border-[var(--rr-border)] bg-[var(--rr-surface)] px-2.5 text-[12.5px] font-medium text-[var(--rr-graphite)] focus:border-[var(--rr-graphite)] focus:outline-none"
              >
                {OUTCOME_OPTIONS.map((option) => (
                  <option key={option.label} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {error ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-6 text-[13.5px] text-[#8F2916]"
            >
              <span>{error}</span>
              <button
                type="button"
                onClick={handleRefresh}
                className="min-h-[34px] rounded-[4px] border border-[#B84531]/40 bg-[#F2765B]/15 px-3 text-[12.5px] font-semibold text-[#8F2916] hover:bg-[#F2765B]/25"
              >
                Retry
              </button>
            </div>
          ) : loading && runs.length === 0 ? (
            <p className="px-4 py-10 text-center font-mono text-[12.5px] text-[#4E5751]">
              Loading check runs…
            </p>
          ) : runs.length === 0 ? (
            <div className="px-4 py-10 text-center">
              <p className="text-[15px] font-semibold text-[var(--rr-graphite)]">
                {hasFilters ? "No matching check runs" : "No check runs recorded yet"}
              </p>
              <p className="mt-1 text-[13.5px] text-[#555F59]">
                {hasFilters
                  ? "Adjust the source or outcome filter to view other evidence records."
                  : "Run a Live API comparison, contract validation, or Test Suite to capture immutable check evidence."}
              </p>
            </div>
          ) : (
            <>
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-left text-[13.5px]">
                  <thead className="border-b border-[var(--rr-border)] bg-[var(--rr-surface)] font-mono text-[11px] uppercase tracking-[0.05em] text-[#555F59]">
                    <tr>
                      <th className="px-4 py-2.5">Endpoint</th>
                      <th className="px-4 py-2.5">Source / Check</th>
                      <th className="px-4 py-2.5">Timestamp</th>
                      <th className="px-4 py-2.5">HTTP</th>
                      <th className="px-4 py-2.5">Baseline</th>
                      <th className="px-4 py-2.5">Outcome</th>
                      <th className="px-4 py-2.5 text-right">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--rr-border)]">
                    {runs.map((run) => (
                      <tr
                        key={run.id}
                        className="transition hover:bg-[var(--rr-signal-paper)]/65"
                      >
                        <td className="px-4 py-3">
                          <div className="font-semibold text-[var(--rr-graphite)]">
                            {run.endpointName || "Unnamed endpoint"}
                          </div>
                          <div
                            title={run.endpointId}
                            className="mt-0.5 font-mono text-[11.5px] text-[#68716B]"
                          >
                            {formatEndpointShortId(run.endpointId)}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-[var(--rr-graphite)]">
                            {formatSourceLabel(run.source)}
                          </div>
                          <div className="mt-0.5 text-[12px] text-[#555F59]">
                            {formatOperationLabel(run.operation)}
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-[12px] tabular-nums text-[#4E5751]">
                          {run.executedAt ? formatDate(run.executedAt) : "—"}
                        </td>
                        <td className="px-4 py-3">
                          <HttpStatusBadge status={run.httpStatus} />
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-[12px] text-[var(--rr-graphite)]">
                          {formatBaselineReference(run)}
                        </td>
                        <td className="px-4 py-3">
                          <StatusPill status={run.outcome} />
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => handleInspect(run)}
                            className="min-h-[32px] rounded-[4px] border border-[var(--rr-border)] bg-[var(--rr-surface)] px-3 text-[12.5px] font-semibold text-[var(--rr-graphite)] transition hover:border-[var(--rr-graphite)] hover:bg-[var(--rr-signal-paper)]"
                          >
                            Inspect
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <ul className="divide-y divide-[var(--rr-border)] md:hidden">
                {runs.map((run) => (
                  <li key={run.id} className="space-y-2.5 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-[var(--rr-graphite)]">
                          {run.endpointName || "Unnamed endpoint"}
                        </p>
                        <p className="mt-0.5 text-[12.5px] text-[#555F59]">
                          {formatSourceLabel(run.source)} · {formatOperationLabel(run.operation)}
                        </p>
                      </div>
                      <StatusPill status={run.outcome} />
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11.5px] text-[#4E5751]">
                      <span>{run.executedAt ? formatDate(run.executedAt) : "—"}</span>
                      <HttpStatusBadge status={run.httpStatus} />
                      <span>Baseline: {formatBaselineReference(run)}</span>
                    </div>
                    <div>
                      <button
                        type="button"
                        onClick={() => handleInspect(run)}
                        className="min-h-[34px] rounded-[4px] border border-[var(--rr-border)] bg-[var(--rr-surface)] px-3 text-[12.5px] font-semibold text-[var(--rr-graphite)]"
                      >
                        Inspect snapshot
                      </button>
                    </div>
                  </li>
                ))}
              </ul>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--rr-border)] bg-[var(--rr-signal-paper)] px-4 py-2.5 text-[12.5px] text-[#4E5751]">
                <span className="font-mono tabular-nums">
                  Showing {start}–{end} of {total}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={page <= 1 || loading}
                    onClick={() => handlePageChange(page - 1)}
                    className="min-h-[32px] rounded-[4px] border border-[var(--rr-border)] bg-[var(--rr-surface)] px-3 font-semibold text-[var(--rr-graphite)] transition hover:border-[var(--rr-graphite)] disabled:opacity-45"
                  >
                    Previous
                  </button>
                  <span className="font-mono tabular-nums">
                    Page {page} of {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={page >= totalPages || loading}
                    onClick={() => handlePageChange(page + 1)}
                    className="min-h-[32px] rounded-[4px] border border-[var(--rr-border)] bg-[var(--rr-surface)] px-3 font-semibold text-[var(--rr-graphite)] transition hover:border-[var(--rr-graphite)] disabled:opacity-45"
                  >
                    Next
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {selectedRun && (
        <CheckRunDetailModal
          run={selectedRun}
          loading={detailLoading}
          error={detailError}
          onClose={handleCloseDetail}
        />
      )}
    </section>
  );
}
