export function DashboardHeader({ onCompare, onLiveApi }) {
  return (
    <header className="flex flex-col justify-between gap-5 border-b border-[var(--rr-border)] pb-6 lg:flex-row lg:items-end">
      <div className="min-w-0">
        <p className="font-mono text-[12px] font-semibold uppercase tracking-[0.08em] text-[#4E5751]">
          01 / WORKSPACE OVERVIEW
        </p>
        <h1 className="mt-2 text-[32px] font-semibold leading-[1.15] tracking-[-0.025em] text-[var(--rr-graphite)] sm:text-[36px]">
          Signal Overview
        </h1>
        <p className="mt-2 max-w-2xl text-[15px] leading-[1.55] text-[#4E5751] sm:text-[16px]">
          A clear view of API contract integrity and response changes.
        </p>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={onLiveApi}
          className="inline-flex min-h-[42px] items-center justify-center rounded-[4px] border border-[#BFC2B6] bg-[var(--rr-surface)] px-4 py-2 text-[13px] font-semibold text-[var(--rr-graphite)] transition hover:border-[var(--rr-graphite)] hover:bg-[var(--rr-sunken)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--rr-graphite)] sm:text-[14px]"
        >
          Open Live API →
        </button>
        <button
          type="button"
          onClick={onCompare}
          className="inline-flex min-h-[42px] items-center justify-center rounded-[4px] border border-[var(--rr-graphite)] bg-[var(--rr-radar-lime)] px-5 py-2 text-[13px] font-semibold text-[var(--rr-graphite)] transition hover:bg-[#CCE85E] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--rr-graphite)] sm:text-[14px]"
        >
          + New comparison
        </button>
      </div>
    </header>
  );
}
