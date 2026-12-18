export function LiveApiHeader({ database }) {
  const dbConnected = database === "Database Connected";

  return (
    <header className="flex flex-col justify-between gap-4 border-b border-[var(--rr-border)] pb-6 sm:flex-row sm:items-end">
      <div className="min-w-0">
        <p className="font-mono text-[12px] font-semibold uppercase tracking-[0.08em] text-[#4E5751]">
          03 / API WORKBENCH
        </p>
        <h1 className="mt-2 text-[32px] font-semibold leading-[1.15] tracking-[-0.025em] text-[var(--rr-graphite)] sm:text-[36px]">
          Request Console
        </h1>
        <p className="mt-2 max-w-2xl text-[15px] leading-[1.55] text-[#4E5751] sm:text-[16px]">
          Send requests, inspect responses and validate API contracts.
        </p>
      </div>

      <div className="inline-flex shrink-0 items-center gap-2 self-start rounded-[4px] border border-[#C8C9BE] bg-[var(--rr-surface)] px-3 py-1.5 font-mono text-[12px] text-[#4E5751] sm:self-auto">
        <span
          aria-hidden="true"
          className={`inline-block size-2 shrink-0 ${
            dbConnected
              ? "rounded-full border border-[var(--rr-graphite)] bg-[var(--rr-radar-lime)]"
              : "rotate-45 bg-[#B84531]"
          }`}
        />
        <span>
          Persistence: {dbConnected ? "MongoDB Atlas" : "LocalStorage"}
        </span>
      </div>
    </header>
  );
}
