import { formatDate, normalizeUrl } from "../../../utils/formatters";

export function BaselinePanel({
  resp,
  liveBaseline,
  sameSelectedUrl,
  saving,
  savingMode = null,
  comparing = false,
  loading,
  baselineFeedback,
  rulesCount,
  onSaveBaseline,
  onFetchAgain,
  onCompareBaseline,
}) {
  const hasUrlMismatch = Boolean(
    resp?.url &&
      liveBaseline?.url &&
      normalizeUrl(liveBaseline.url) !== normalizeUrl(resp.url),
  );

  return (
    <aside
      aria-label="Baseline management"
      className="flex min-w-0 flex-col justify-between rounded-[6px] border border-[#C8C9BE] bg-[var(--rr-surface)]"
    >
      <div>
        <div className="flex items-center justify-between gap-2 border-b border-[var(--rr-border)] px-5 py-3.5">
          <div>
            <span className="block font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[#4E5751]">
              04 / CONTRACT BASELINE
            </span>
            <h2 className="mt-0.5 text-[16px] font-semibold text-[var(--rr-graphite)]">
              Baseline Management
            </h2>
          </div>
          {liveBaseline ? (
            <span className="inline-flex items-center gap-1.5 rounded-[3px] border border-[#96B332] bg-[#EEF5D3] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#2B3D05]">
              <span
                aria-hidden="true"
                className="inline-block size-1.5 rounded-full bg-[#3D520A]"
              />
              Saved
            </span>
          ) : (
            <span className="rounded-[3px] border border-[var(--rr-border)] bg-[var(--rr-signal-paper)] px-2 py-0.5 font-mono text-[11px] font-medium text-[#4E5751]">
              None
            </span>
          )}
        </div>

        <div className="space-y-4 p-5">
          {liveBaseline ? (
            <div className="space-y-2.5">
              <div>
                <div className="text-[14px] font-semibold text-[var(--rr-graphite)]">
                  {liveBaseline.name}
                </div>
                <p
                  title={liveBaseline.url}
                  className="mt-0.5 break-all font-mono text-[12px] text-[#4E5751]"
                >
                  {liveBaseline.url}
                </p>
              </div>

              <dl className="grid grid-cols-2 gap-2 rounded-[4px] border border-[var(--rr-border)] bg-[var(--rr-signal-paper)]/70 p-3 font-mono text-[12px]">
                <div>
                  <dt className="text-[11px] uppercase text-[#4E5751]">
                    Storage
                  </dt>
                  <dd className="mt-0.5 font-semibold text-[var(--rr-graphite)]">
                    {liveBaseline.storage}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] uppercase text-[#4E5751]">
                    Baseline HTTP
                  </dt>
                  <dd className="mt-0.5 font-semibold text-[var(--rr-graphite)]">
                    {liveBaseline.status != null
                      ? `HTTP ${liveBaseline.status}`
                      : "—"}
                  </dd>
                </div>
                <div className="col-span-2 border-t border-[var(--rr-border)] pt-2">
                  <dt className="text-[11px] uppercase text-[#4E5751]">
                    Saved At
                  </dt>
                  <dd className="mt-0.5 text-[var(--rr-graphite)]">
                    {liveBaseline.savedAt
                      ? formatDate(liveBaseline.savedAt)
                      : "—"}
                  </dd>
                </div>
                <div className="col-span-2 border-t border-[var(--rr-border)] pt-2">
                  <dt className="text-[11px] uppercase text-[#4E5751]">
                    Active Rules
                  </dt>
                  <dd className="mt-0.5 text-[var(--rr-graphite)]">
                    {rulesCount > 0
                      ? `${rulesCount} rule${rulesCount === 1 ? "" : "s"} configured`
                      : "No validation rules"}
                  </dd>
                </div>
              </dl>
            </div>
          ) : (
            <div className="rounded-[4px] border border-dashed border-[#BFC2B6] bg-[var(--rr-signal-paper)]/60 px-4 py-4 text-[13px] leading-[1.5] text-[#4E5751]">
              No baseline selected for this URL. Send a GET request returning
              JSON and click <strong className="text-[var(--rr-graphite)]">Save as Baseline</strong>.
            </div>
          )}

          {hasUrlMismatch && (
            <div
              role="status"
              className="rounded-[4px] border border-[#D97706]/50 bg-[#FEF3C7] px-3.5 py-2.5 text-[12.5px] leading-[1.5] text-[#78350F]"
            >
              <strong>Endpoint mismatch:</strong> Selected baseline belongs to{" "}
              <span className="break-all font-mono">{liveBaseline.url}</span>,
              not <span className="break-all font-mono">{resp.url}</span>.
              Saving will create a separate contract; comparison requires
              matching endpoints.
            </div>
          )}

          {baselineFeedback && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-[4px] border border-[#96B332] bg-[#EEF5D3] px-3.5 py-2.5 text-[12.5px] font-semibold text-[#2B3D05]"
            >
              <svg
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
                className="size-4 shrink-0"
              >
                <path d="M3.5 8.5 6.5 11.5 12.5 5" />
              </svg>
              <span>{baselineFeedback}</span>
            </div>
          )}
        </div>
      </div>

      {resp && (
        <div className="space-y-2.5 border-t border-[var(--rr-border)] bg-[var(--rr-signal-paper)]/55 px-5 py-4">
          <button
            type="button"
            onClick={onSaveBaseline}
            disabled={saving || !resp.isJson}
            aria-busy={saving}
            className="inline-flex min-h-[42px] w-full items-center justify-center rounded-[4px] border border-[var(--rr-graphite)] bg-[var(--rr-radar-lime)] px-4 py-2 text-[13px] font-semibold text-[var(--rr-graphite)] transition hover:bg-[#CCE85E] disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--rr-graphite)] sm:text-[14px]"
          >
            {saving
              ? savingMode === "update"
                ? "Updating baseline..."
                : "Saving baseline..."
              : sameSelectedUrl
                ? "Update Baseline"
                : "Save as Baseline"}
          </button>

          {liveBaseline &&
            resp.isJson &&
            liveBaseline.isJson &&
            sameSelectedUrl && (
              <button
                type="button"
                onClick={onCompareBaseline}
                disabled={comparing}
                aria-busy={comparing}
                className="inline-flex min-h-[42px] w-full items-center justify-center rounded-[4px] border border-[var(--rr-graphite)] bg-[var(--rr-graphite)] px-4 py-2 text-[13px] font-semibold text-[var(--rr-radar-lime)] transition hover:bg-[var(--rr-graphite-secondary)] disabled:cursor-not-allowed disabled:opacity-65 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--rr-graphite)] sm:text-[14px]"
              >
                {comparing ? "Comparing..." : "Compare with Baseline →"}
              </button>
            )}

          <button
            type="button"
            onClick={onFetchAgain}
            disabled={loading}
            className="inline-flex min-h-[40px] w-full items-center justify-center rounded-[4px] border border-[#BFC2B6] bg-[var(--rr-surface)] px-4 py-2 text-[13px] font-semibold text-[var(--rr-graphite)] transition hover:border-[var(--rr-graphite)] hover:bg-[var(--rr-sunken)] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--rr-graphite)] sm:text-[14px]"
          >
            {loading ? "Fetching…" : "Fetch Again"}
          </button>
        </div>
      )}
    </aside>
  );
}
