import { useState } from "react";
import { formatDate } from "../../../utils/formatters";
import { compareHttpStatus } from "../responseClassification";

function formatSavedTimestamp(value) {
  if (!value) return null;
  const parsed = Date.parse(value);
  if (Number.isNaN(parsed)) return null;
  return formatDate(value);
}

function InspectableCell({ value, tone = "neutral" }) {
  const [expanded, setExpanded] = useState(false);

  if (value === undefined) {
    return <span className="font-mono text-[13px] text-[#68716B]">—</span>;
  }

  const isComplex = typeof value === "object" && value !== null;
  const compactText = JSON.stringify(value);
  const prettyText = isComplex ? JSON.stringify(value, null, 2) : String(value);
  const isLong = compactText.length > 72 || isComplex;

  const boxClass =
    tone === "removed"
      ? "border-[#B84531]/30 bg-[#F2765B]/10 text-[#6F1E10]"
      : tone === "added"
        ? "border-[#96B332]/60 bg-[#EEF5D3]/60 text-[#233204]"
        : "border-[#D8D9CF] bg-[var(--rr-signal-paper)] text-[var(--rr-graphite)]";

  return (
    <div className="min-w-0 space-y-1.5">
      {expanded ? (
        <pre
          className={`max-h-48 overflow-auto rounded-[4px] border px-2.5 py-2 font-mono text-[12px] leading-[1.5] break-words whitespace-pre-wrap ${boxClass}`}
        >
          {prettyText}
        </pre>
      ) : (
        <code
          className={`block rounded-[4px] border px-2.5 py-1 font-mono text-[13px] leading-[1.45] break-all ${boxClass}`}
        >
          {isLong ? `${compactText.slice(0, 72)}…` : compactText}
        </code>
      )}
      {isLong && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="font-mono text-[12px] font-semibold text-[#4E5751] underline decoration-[#BFC2B6] underline-offset-2 transition hover:text-[var(--rr-graphite)]"
        >
          {expanded ? "Collapse value" : "Inspect full value"}
        </button>
      )}
    </div>
  );
}

export function BaselineComparison({ comparison, comparisonContext = null }) {
  if (!comparison) return null;

  const changes = comparison.changes || [];
  const breaking = comparison.summary?.breaking ?? 0;
  const added = comparison.summary?.added ?? 0;
  const unchanged = Boolean(comparison.summary?.unchanged);
  const savedAtText = formatSavedTimestamp(comparisonContext?.baselineSavedAt);
  const statusInfo = compareHttpStatus(
    comparisonContext?.baselineStatus,
    comparisonContext?.responseStatus,
  );

  return (
    <section aria-label="Baseline comparison results" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="font-mono text-[12px] font-semibold uppercase tracking-[0.08em] text-[#4E5751]">
            04B / BASELINE DRIFT REPORT
          </p>
          <h2 className="mt-1 text-[17px] font-semibold leading-[1.35] text-[var(--rr-graphite)] sm:text-[18px]">
            Comparison Results
          </h2>
        </div>
        <span className="font-mono text-[12px] text-[#4E5751] sm:text-[13px]">
          {changes.length} structural change{changes.length === 1 ? "" : "s"}{" "}
          detected
        </span>
      </div>

      {comparisonContext && (
        <dl
          aria-label="Comparison context"
          className="grid grid-cols-1 gap-3 rounded-[6px] border border-[#C8C9BE] bg-[var(--rr-surface)] px-4 py-3.5 sm:grid-cols-2 lg:grid-cols-4 sm:px-5"
        >
          <div className="min-w-0">
            <dt className="font-mono text-[11px] font-semibold uppercase tracking-[0.07em] text-[#4E5751]">
              Baseline endpoint
            </dt>
            <dd className="mt-1 break-words text-[13.5px] font-semibold text-[var(--rr-graphite)]">
              {comparisonContext.baselineName || "—"}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="font-mono text-[11px] font-semibold uppercase tracking-[0.07em] text-[#4E5751]">
              Baseline saved
            </dt>
            <dd className="mt-1 font-mono text-[12.5px] text-[var(--rr-graphite)]">
              {savedAtText || "Not recorded"}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="font-mono text-[11px] font-semibold uppercase tracking-[0.07em] text-[#4E5751]">
              Baseline URL
            </dt>
            <dd
              title={comparisonContext.baselineUrl || undefined}
              className="mt-1 break-all font-mono text-[12.5px] text-[#4E5751]"
            >
              {comparisonContext.baselineUrl || "—"}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="font-mono text-[11px] font-semibold uppercase tracking-[0.07em] text-[#4E5751]">
              Current response URL
            </dt>
            <dd
              title={comparisonContext.responseUrl || undefined}
              className="mt-1 break-all font-mono text-[12.5px] text-[#4E5751]"
            >
              {comparisonContext.responseUrl || "—"}
            </dd>
          </div>
          {(statusInfo.hasBaselineStatus || statusInfo.hasCurrentStatus) && (
            <div className="col-span-1 min-w-0 border-t border-[var(--rr-border)] pt-3 sm:col-span-2 lg:col-span-4">
              <dt className="font-mono text-[11px] font-semibold uppercase tracking-[0.07em] text-[#4E5751]">
                HTTP status signal (independent of structural drift)
              </dt>
              <dd className="mt-1.5 flex flex-wrap items-center gap-2 font-mono text-[12.5px]">
                <span className="rounded-[3px] border border-[#C8C9BE] bg-[var(--rr-signal-paper)] px-2.5 py-0.5 text-[var(--rr-graphite)]">
                  Baseline:{" "}
                  {statusInfo.hasBaselineStatus
                    ? `HTTP ${statusInfo.baselineStatus} (${statusInfo.baselineIs2xx ? "2xx" : "non-2xx"})`
                    : "Not recorded"}
                </span>
                <span
                  className={`rounded-[3px] border px-2.5 py-0.5 font-semibold ${
                    statusInfo.hasCurrentStatus && !statusInfo.currentIs2xx
                      ? "border-[#B84531]/45 bg-[#F2765B]/15 text-[#8F2916]"
                      : "border-[#96B332] bg-[#EEF5D3] text-[#2B3D05]"
                  }`}
                >
                  Current:{" "}
                  {statusInfo.hasCurrentStatus
                    ? `HTTP ${statusInfo.currentStatus} (${statusInfo.category})`
                    : "Not recorded"}
                </span>
                {statusInfo.statusChanged && (
                  <span className="rounded-[3px] border border-[#D97706]/50 bg-[#FEF3C7] px-2.5 py-0.5 font-semibold text-[#78350F]">
                    Status changed: {statusInfo.baselineStatus} →{" "}
                    {statusInfo.currentStatus}
                  </span>
                )}
              </dd>
            </div>
          )}
        </dl>
      )}

      {statusInfo.hasCurrentStatus && !statusInfo.currentIs2xx && (
        <div
          role="alert"
          className="rounded-[6px] border border-[#B84531]/50 bg-[#F2765B]/15 px-5 py-3.5 text-[13.5px] leading-[1.5] text-[#7D2212]"
        >
          <strong>Target returned HTTP {statusInfo.currentStatus} (non-2xx).</strong>{" "}
          {changes.length === 0
            ? "Structural equality does not indicate a healthy API response."
            : "HTTP status is reported separately from the structural differences below."}
        </div>
      )}

      {/* Integrated 3-column summary strip */}
      <div className="grid grid-cols-1 divide-y divide-[var(--rr-border)] rounded-[6px] border border-[#C8C9BE] bg-[var(--rr-surface)] md:grid-cols-3 md:divide-x md:divide-y-0">
        <div className="px-5 py-4">
          <div className="font-mono text-[12px] font-semibold uppercase tracking-[0.07em] text-[#4E5751]">
            Breaking changes
          </div>
          <div
            className={`mt-2 font-mono text-[30px] font-semibold leading-none tracking-tight tabular-nums ${
              breaking > 0 ? "text-[#B84531]" : "text-[var(--rr-graphite)]"
            }`}
          >
            {breaking}
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="font-mono text-[12px] font-semibold uppercase tracking-[0.07em] text-[#4E5751]">
            Fields added
          </div>
          <div className="mt-2 flex items-center gap-2">
            <span className="font-mono text-[30px] font-semibold leading-none tracking-tight tabular-nums text-[var(--rr-graphite)]">
              {added}
            </span>
            {added > 0 && (
              <span
                aria-hidden="true"
                className="inline-block size-2.5 rounded-full border border-[var(--rr-graphite)] bg-[var(--rr-radar-lime)]"
              />
            )}
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="font-mono text-[12px] font-semibold uppercase tracking-[0.07em] text-[#4E5751]">
            Structure status
          </div>
          <div className="mt-2">
            {unchanged ? (
              <span className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#96B332] bg-[#EEF5D3] px-3 py-1 font-mono text-[13px] font-semibold text-[#2B3D05]">
                Structure unchanged
              </span>
            ) : (
              <span
                className={`inline-flex items-center gap-1.5 rounded-[4px] border px-3 py-1 font-mono text-[13px] font-semibold ${
                  breaking > 0
                    ? "border-[#B84531]/45 bg-[#F2765B]/15 text-[#8F2916]"
                    : "border-[#BFC2B6] bg-[var(--rr-sunken)] text-[var(--rr-graphite)]"
                }`}
              >
                {breaking > 0 ? "Breaking drift" : "Changed"}
              </span>
            )}
          </div>
        </div>
      </div>

      {changes.length === 0 ? (
        <div className="rounded-[6px] border border-[#96B332] bg-[#EEF5D3]/60 px-5 py-5">
          <h3 className="text-[16px] font-semibold text-[#253404]">
            Structure unchanged
          </h3>
          <p className="mt-1 text-[14px] leading-[1.55] text-[#334707]">
            No structural differences detected. Field values may differ;
            ResponseRadar compares field presence, nesting and data types, not
            ordinary primitive values.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-[6px] border border-[#C8C9BE] bg-[var(--rr-surface)]">
          <div className="hidden lg:block">
            <table className="w-full table-fixed border-collapse text-left">
              <colgroup>
                <col className="w-[35%]" />
                <col className="w-[24%]" />
                <col className="w-[24%]" />
                <col className="w-[17%]" />
              </colgroup>
              <thead className="border-b border-[var(--rr-border)] bg-[var(--rr-sunken)]/70 font-mono text-[12px] uppercase tracking-[0.07em] text-[#4E5751]">
                <tr>
                  <th className="px-5 py-3 font-semibold">Path</th>
                  <th className="px-4 py-3 font-semibold">Previous</th>
                  <th className="px-4 py-3 font-semibold">New</th>
                  <th className="px-5 py-3 text-right font-semibold">
                    Severity
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--rr-border)]">
                {changes.map((change, i) => {
                  const isBreaking = change.severity === "breaking";
                  return (
                    <tr
                      key={`${change.path}-${i}`}
                      className="align-top transition-colors hover:bg-[var(--rr-signal-paper)]/60"
                    >
                      <td className="px-5 py-4">
                        <code className="inline-block max-w-full break-all rounded-[4px] border border-[var(--rr-border)] bg-[var(--rr-signal-paper)] px-2 py-1 font-mono text-[13px] font-semibold text-[var(--rr-graphite)]">
                          {change.path}
                        </code>
                        {change.message && (
                          <p className="mt-1.5 text-[13px] text-[#4E5751]">
                            {change.message}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-4">
                        <InspectableCell
                          value={change.previousValue}
                          tone={
                            change.kind === "removed" ||
                            change.kind === "type_changed"
                              ? "removed"
                              : "neutral"
                          }
                        />
                      </td>
                      <td className="px-4 py-4">
                        <InspectableCell
                          value={change.newValue}
                          tone={
                            change.kind === "added" ||
                            change.kind === "type_changed"
                              ? "added"
                              : "neutral"
                          }
                        />
                      </td>
                      <td className="px-5 py-4 text-right">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-[3px] border px-2.5 py-0.5 font-mono text-[12px] font-semibold uppercase ${
                            isBreaking
                              ? "border-[#B84531]/45 bg-[#F2765B]/15 text-[#8F2916]"
                              : "border-[#96B332]/75 bg-[#EEF5D3] text-[#2B3D05]"
                          }`}
                        >
                          <span
                            aria-hidden="true"
                            className={`inline-block size-1.5 shrink-0 ${
                              isBreaking
                                ? "rotate-45 bg-[#B84531]"
                                : "rounded-full bg-[#3D520A]"
                            }`}
                          />
                          {isBreaking ? "BREAKING" : "NON-BREAKING"}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile & Tablet stacked rows */}
          <div className="divide-y divide-[var(--rr-border)] lg:hidden">
            {changes.map((change, i) => {
              const isBreaking = change.severity === "breaking";
              return (
                <article key={`${change.path}-${i}`} className="space-y-2.5 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <code className="max-w-full break-all rounded-[4px] border border-[var(--rr-border)] bg-[var(--rr-signal-paper)] px-2 py-1 font-mono text-[13px] font-semibold text-[var(--rr-graphite)]">
                      {change.path}
                    </code>
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-[3px] border px-2.5 py-0.5 font-mono text-[12px] font-semibold uppercase ${
                        isBreaking
                          ? "border-[#B84531]/45 bg-[#F2765B]/15 text-[#8F2916]"
                          : "border-[#96B332]/75 bg-[#EEF5D3] text-[#2B3D05]"
                      }`}
                    >
                      {isBreaking ? "BREAKING" : "NON-BREAKING"}
                    </span>
                  </div>
                  {change.message && (
                    <p className="text-[13px] text-[#4E5751]">
                      {change.message}
                    </p>
                  )}
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div>
                      <span className="mb-1 block font-mono text-[11px] font-semibold uppercase text-[#4E5751]">
                        Previous
                      </span>
                      <InspectableCell value={change.previousValue} />
                    </div>
                    <div>
                      <span className="mb-1 block font-mono text-[11px] font-semibold uppercase text-[#4E5751]">
                        New
                      </span>
                      <InspectableCell value={change.newValue} />
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
