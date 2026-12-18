export function ComparisonSummary({ result, compareSource, loading }) {
  const changes = result?.changes || [];
  const breaking = result?.summary?.breaking ?? 0;
  const added = result?.summary?.added ?? 0;
  const unchanged = Boolean(result?.summary?.unchanged);

  return (
    <section aria-label="Change report summary" className="space-y-4">
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
        <div>
          <p className="font-mono text-[12px] font-semibold uppercase tracking-[0.08em] text-[#4E5751]">
            03 / CHANGE REPORT
          </p>
          <h2 className="mt-1 text-[17px] font-semibold leading-[1.35] text-[var(--rr-graphite)] sm:text-[18px]">
            Change Report
          </h2>
        </div>
        {!loading && result && (
          <p className="font-mono text-[12px] text-[#4E5751] sm:text-[13px]">
            {changes.length} structural change
            {changes.length === 1 ? "" : "s"}
            {compareSource ? ` · ${compareSource}` : ""}
          </p>
        )}
      </div>

      {loading && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-3 rounded-[6px] border border-[#C8C9BE] bg-[var(--rr-surface)] px-5 py-4 text-[14px] font-medium text-[var(--rr-graphite)]"
        >
          <span
            aria-hidden="true"
            className="inline-block size-2.5 shrink-0 animate-pulse rounded-full border border-[var(--rr-graphite)] bg-[var(--rr-radar-lime)]"
          />
          <span>
            Comparing baseline and latest JSON structures via backend engine…
          </span>
        </div>
      )}

      {!loading && result && (
        <div className="grid grid-cols-1 divide-y divide-[var(--rr-border)] rounded-[6px] border border-[#C8C9BE] bg-[var(--rr-surface)] md:grid-cols-3 md:divide-x md:divide-y-0">
          <div className="px-6 py-5">
            <div className="font-mono text-[12px] font-semibold uppercase tracking-[0.07em] text-[#4E5751]">
              Breaking changes
            </div>
            <div
              className={`mt-2.5 font-mono text-[32px] font-semibold leading-none tracking-tight tabular-nums ${
                breaking > 0 ? "text-[#B84531]" : "text-[var(--rr-graphite)]"
              }`}
            >
              {breaking}
            </div>
            <p className="mt-2 text-[13px] leading-[1.45] text-[#4E5751] sm:text-[14px]">
              Removed fields or incompatible type drift
            </p>
          </div>

          <div className="px-6 py-5">
            <div className="font-mono text-[12px] font-semibold uppercase tracking-[0.07em] text-[#4E5751]">
              Fields added
            </div>
            <div className="mt-2.5 flex items-center gap-2.5">
              <span className="font-mono text-[32px] font-semibold leading-none tracking-tight tabular-nums text-[var(--rr-graphite)]">
                {added}
              </span>
              {added > 0 && (
                <span
                  aria-hidden="true"
                  className="inline-block size-2.5 rounded-full border border-[var(--rr-graphite)] bg-[var(--rr-radar-lime)]"
                />
              )}
            </div>
            <p className="mt-2 text-[13px] leading-[1.45] text-[#4E5751] sm:text-[14px]">
              Non-breaking additions in latest response
            </p>
          </div>

          <div className="px-6 py-5">
            <div className="font-mono text-[12px] font-semibold uppercase tracking-[0.07em] text-[#4E5751]">
              Structure status
            </div>
            <div className="mt-2.5 flex items-center gap-2">
              {unchanged ? (
                <span className="inline-flex items-center gap-2 rounded-[4px] border border-[#96B332] bg-[#EEF5D3] px-3 py-1.5 font-mono text-[14px] font-semibold text-[#2B3D05]">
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
                  <span>Structure unchanged</span>
                </span>
              ) : (
                <span
                  className={`inline-flex items-center gap-2 rounded-[4px] border px-3 py-1.5 font-mono text-[14px] font-semibold ${
                    breaking > 0
                      ? "border-[#B84531]/45 bg-[#F2765B]/15 text-[#8F2916]"
                      : "border-[#BFC2B6] bg-[var(--rr-sunken)] text-[var(--rr-graphite)]"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`inline-block size-2 rotate-45 ${
                      breaking > 0 ? "bg-[#B84531]" : "bg-[var(--rr-graphite)]"
                    }`}
                  />
                  <span>
                    {breaking > 0 ? "Breaking drift" : "Non-breaking drift"}
                  </span>
                </span>
              )}
            </div>
            <p className="mt-2.5 text-[13px] leading-[1.45] text-[#4E5751] sm:text-[14px]">
              {unchanged
                ? "All keys and types match the baseline."
                : `${changes.length} structural difference${changes.length === 1 ? "" : "s"} detected.`}
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
