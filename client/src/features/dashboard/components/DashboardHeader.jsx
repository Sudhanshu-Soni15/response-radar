export function DashboardHeader({ onCompare, onLiveApi }) {
  return (
    <header className="flex flex-col justify-between gap-4 border-b border-[var(--rr-border)] pb-5 sm:flex-row sm:items-end">
      <div>
        <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--rr-muted)]">
          01 / WORKSPACE OVERVIEW
        </p>
        <h1 className="mt-1.5 text-2xl font-semibold tracking-[-0.025em] text-[var(--rr-graphite)] sm:text-[26px]">
          Signal Overview
        </h1>
        <p className="mt-1 text-sm text-[var(--rr-muted)]">
          A clear view of API contract integrity and response changes.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={onLiveApi}
          className="rounded-[4px] border border-[var(--rr-border)] bg-[var(--rr-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--rr-graphite)] transition hover:border-[#BFC2B6] hover:bg-[var(--rr-sunken)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--rr-graphite)]"
        >
          Open Live API →
        </button>
        <button
          type="button"
          onClick={onCompare}
          className="rounded-[4px] border border-[var(--rr-graphite)] bg-[var(--rr-radar-lime)] px-4 py-2 text-xs font-semibold text-[var(--rr-graphite)] transition hover:bg-[#CCE85E] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--rr-graphite)]"
        >
          + New comparison
        </button>
      </div>
    </header>
  );
}
