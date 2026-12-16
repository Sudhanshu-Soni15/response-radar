import { BrandMark } from "../brand/BrandMark";

function StatusDot({ state }) {
  const color =
    state === "connected"
      ? "bg-[var(--rr-radar-lime)]"
      : state === "checking"
        ? "bg-amber-400"
        : "bg-[var(--rr-signal-coral)]";
  return (
    <span
      aria-hidden="true"
      className={`inline-block size-2 shrink-0 rounded-full ${color}`}
    />
  );
}

export function TopBrandBar({
  connection,
  database,
  mobileOpen,
  onToggleMobile,
  onSelectPage,
  onHelp,
}) {
  const backendState =
    connection === "Backend Connected"
      ? "connected"
      : connection === "Checking"
        ? "checking"
        : "unavailable";
  const dbState =
    database === "Database Connected" ? "connected" : "unavailable";

  return (
    <div className="border-b border-[#2D3936] bg-[var(--rr-graphite)] text-[#FAF9F3]">
      <div className="mx-auto flex h-14 max-w-[1400px] items-center justify-between gap-2 px-4 sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={() => onSelectPage("Dashboard")}
            className="flex items-center gap-2.5 rounded-[4px] py-1 pr-1 text-left transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--rr-radar-lime)]"
          >
            <BrandMark className="size-7 shrink-0" />
            <span className="truncate text-[15px] font-semibold tracking-tight text-[#FAF9F3]">
              Response
              <span className="text-[var(--rr-radar-lime)]">Radar</span>
            </span>
          </button>
          <span
            aria-hidden="true"
            className="hidden h-4 w-px bg-[#34423E] sm:block"
          />
          <span className="hidden font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-[#9BA49E] sm:inline">
            SIGNAL DESK
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => onSelectPage("Settings")}
            aria-label={`Backend status: ${connection}. Open Settings`}
            title={`Backend: ${connection}`}
            className="flex items-center gap-1.5 rounded-[4px] border border-[#2F3B37] bg-[#1D2825] px-2 py-1 font-mono text-[11px] text-[#DCE2DD] transition hover:border-[#4D5C57] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--rr-radar-lime)]"
          >
            <StatusDot state={backendState} />
            <span className="text-[#9BA49E] md:hidden">API</span>
            <span className="hidden md:inline">{connection}</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectPage("Settings")}
            aria-label={`Database status: ${database}. Open Settings`}
            title={`MongoDB: ${database}`}
            className="flex items-center gap-1.5 rounded-[4px] border border-[#2F3B37] bg-[#1D2825] px-2 py-1 font-mono text-[11px] text-[#DCE2DD] transition hover:border-[#4D5C57] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--rr-radar-lime)]"
          >
            <StatusDot state={dbState} />
            <span className="text-[#9BA49E] md:hidden">DB</span>
            <span className="hidden md:inline">{database}</span>
          </button>

          <button
            type="button"
            onClick={onHelp}
            aria-label="How ResponseRadar works"
            className="flex items-center gap-1.5 rounded-[4px] border border-[#34423E] px-2 py-1 text-xs font-medium text-[#CBD2CD] transition hover:border-[#68716B] hover:text-[#FAF9F3] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--rr-radar-lime)]"
          >
            <svg
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              className="size-3.5 shrink-0"
            >
              <circle cx="8" cy="8" r="6" />
              <path d="M6.4 6.2a1.7 1.7 0 0 1 3.2.8c0 1.1-1.6 1.4-1.6 2.3" />
              <circle cx="8" cy="11.6" r="0.6" fill="currentColor" stroke="none" />
            </svg>
            <span className="hidden sm:inline">Help</span>
          </button>

          <button
            type="button"
            onClick={onToggleMobile}
            aria-expanded={mobileOpen}
            aria-controls="mobile-primary-nav"
            aria-label={
              mobileOpen ? "Close navigation menu" : "Open navigation menu"
            }
            className="flex items-center justify-center rounded-[4px] border border-[#34423E] p-1.5 text-[#DCE2DD] transition hover:border-[#68716B] hover:text-[#FAF9F3] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--rr-radar-lime)] md:hidden"
          >
            {mobileOpen ? (
              <svg
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                aria-hidden="true"
                className="size-4"
              >
                <path d="M4 4l8 8M12 4l-8 8" />
              </svg>
            ) : (
              <svg
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                aria-hidden="true"
                className="size-4"
              >
                <path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11" />
              </svg>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
