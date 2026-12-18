const SOURCE_LABELS = {
  Demo: {
    badge: "Simulated Demo",
    note: "Simulated baseline data — not fetched from a live API.",
    simulated: true,
  },
  "Simulated demo": {
    badge: "Simulated Change",
    note: "Simulated API change data — not fetched from a live API.",
    simulated: true,
  },
  "Manual input": {
    badge: "Manual JSON",
    note: "Structural comparison ignores primitive value edits unless types change.",
    simulated: false,
  },
};

export function ComparisonToolbar({
  inputSource,
  loading,
  onLoadDemo,
  onSimulateChange,
  onReset,
  onCompare,
}) {
  const sourceMeta = SOURCE_LABELS[inputSource] || {
    badge: inputSource || "Snapshot Input",
    note: "Structural comparison inspects added, removed, and type-changed fields.",
    simulated: false,
  };

  return (
    <section
      aria-label="Comparison controls"
      className="rounded-[6px] border border-[#C8C9BE] bg-[var(--rr-surface)] px-4 py-4 sm:px-5"
    >
      <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
          <span
            className={`inline-flex items-center gap-1.5 rounded-[3px] border px-2.5 py-1 font-mono text-[12px] font-semibold ${
              sourceMeta.simulated
                ? "border-[#BFC2B6] bg-[var(--rr-sunken)] text-[var(--rr-graphite)]"
                : "border-[var(--rr-border)] bg-[var(--rr-signal-paper)] text-[#4E5751]"
            }`}
          >
            <span
              aria-hidden="true"
              className={`inline-block size-1.5 rounded-full ${
                sourceMeta.simulated ? "bg-amber-600" : "bg-[#4E5751]"
              }`}
            />
            {sourceMeta.badge}
          </span>
          <p className="text-[13px] leading-[1.45] text-[#4E5751] sm:text-[14px]">
            {sourceMeta.note}
          </p>
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onLoadDemo}
              disabled={loading}
              className="inline-flex min-h-[40px] flex-1 items-center justify-center rounded-[4px] border border-[#BFC2B6] bg-[var(--rr-surface)] px-3.5 py-2 text-[13px] font-semibold text-[var(--rr-graphite)] transition hover:border-[var(--rr-graphite)] hover:bg-[var(--rr-sunken)] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--rr-graphite)] sm:flex-none sm:text-[14px]"
            >
              Load Demo
            </button>
            <button
              type="button"
              onClick={onSimulateChange}
              disabled={loading}
              className="inline-flex min-h-[40px] flex-1 items-center justify-center rounded-[4px] border border-[#BFC2B6] bg-[var(--rr-surface)] px-3.5 py-2 text-[13px] font-semibold text-[var(--rr-graphite)] transition hover:border-[var(--rr-graphite)] hover:bg-[var(--rr-sunken)] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--rr-graphite)] sm:flex-none sm:text-[14px]"
            >
              Simulate API Change
            </button>
            <span
              aria-hidden="true"
              className="mx-0.5 hidden h-5 w-px bg-[var(--rr-border)] sm:block"
            />
            <button
              type="button"
              onClick={onReset}
              disabled={loading}
              className="inline-flex min-h-[40px] items-center justify-center rounded-[4px] border border-[var(--rr-border)] bg-transparent px-3.5 py-2 text-[13px] font-medium text-[#4E5751] transition hover:border-[var(--rr-graphite)] hover:bg-[var(--rr-sunken)] hover:text-[var(--rr-graphite)] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--rr-graphite)] sm:text-[14px]"
            >
              Reset
            </button>
          </div>

          <button
            type="button"
            onClick={onCompare}
            disabled={loading}
            className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-[4px] border border-[var(--rr-graphite)] bg-[var(--rr-graphite)] px-5 py-2 text-[14px] font-semibold text-[var(--rr-radar-lime)] transition hover:bg-[var(--rr-graphite-secondary)] disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--rr-graphite)] sm:w-auto"
          >
            {loading ? (
              <>
                <span
                  aria-hidden="true"
                  className="inline-block size-2 animate-pulse rounded-full bg-[var(--rr-radar-lime)]"
                />
                <span>Comparing…</span>
              </>
            ) : (
              <span>Compare responses →</span>
            )}
          </button>
        </div>
      </div>
    </section>
  );
}
