import { normalizeUrl } from "../../../utils/formatters";

export function SavedContracts({
  contracts,
  contractsLoading,
  contractsError,
  liveBaseline,
  activeUrl,
  onLoad,
  onDelete,
}) {
  return (
    <section
      aria-label="Saved API contracts"
      className="rounded-[6px] border border-[#C8C9BE] bg-[var(--rr-surface)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--rr-border)] px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <h2 className="text-[15px] font-semibold text-[var(--rr-graphite)] sm:text-[16px]">
            Saved Contracts
          </h2>
          <span className="rounded-[3px] border border-[#C8C9BE] bg-[var(--rr-signal-paper)] px-2 py-0.5 font-mono text-[12px] font-semibold tabular-nums text-[var(--rr-graphite)]">
            {contracts.length}
          </span>
        </div>
        {contractsLoading && (
          <span className="font-mono text-[12px] text-[#4E5751]">
            Loading saved contracts…
          </span>
        )}
      </div>

      {contractsError && (
        <div
          role="alert"
          className="border-b border-[#D97706]/30 bg-[#FEF3C7]/70 px-5 py-2.5 text-[13px] text-[#78350F]"
        >
          {contractsError}
        </div>
      )}

      {contracts.length === 0 ? (
        <div className="px-5 py-5 text-[14px] text-[#4E5751]">
          {contractsLoading
            ? "Loading contracts…"
            : "No saved contracts yet. Fetch an endpoint and save a baseline to store it here."}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 sm:p-5">
          {contracts.map((c) => {
            const isSelected = Boolean(
              (liveBaseline?.contractId && liveBaseline.contractId === c.id) ||
                (liveBaseline?.id && liveBaseline.id === c.id) ||
                (!liveBaseline &&
                  activeUrl &&
                  normalizeUrl(activeUrl) === normalizeUrl(c.url)),
            );
            const ruleCount = Array.isArray(c.validationRules)
              ? c.validationRules.length
              : 0;

            return (
              <div
                key={c.id}
                className={`flex min-w-0 items-stretch overflow-hidden rounded-[4px] border transition-colors ${
                  isSelected
                    ? "border-[var(--rr-graphite)] bg-[#EEF5D3]/50 ring-1 ring-[var(--rr-graphite)]"
                    : "border-[#D8D9CF] bg-[var(--rr-signal-paper)]/65 hover:border-[#9EA297] hover:bg-[var(--rr-sunken)]/70"
                }`}
              >
                <button
                  type="button"
                  onClick={() => onLoad(c)}
                  aria-pressed={isSelected}
                  className="min-w-0 flex-1 px-3.5 py-2.5 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--rr-graphite)]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        aria-hidden="true"
                        className={`inline-block size-2 shrink-0 rounded-full ${
                          isSelected
                            ? "border border-[var(--rr-graphite)] bg-[var(--rr-radar-lime)]"
                            : "bg-[#9EA297]"
                        }`}
                      />
                      <span className="truncate text-[14px] font-semibold text-[var(--rr-graphite)]">
                        {c.name}
                      </span>
                    </span>
                    {ruleCount > 0 && (
                      <span className="shrink-0 rounded-[2px] border border-[#C8C9BE] bg-[var(--rr-surface)] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[#4E5751]">
                        {ruleCount} {ruleCount === 1 ? "rule" : "rules"}
                      </span>
                    )}
                  </div>
                  <span
                    title={c.url}
                    className="mt-1 block truncate font-mono text-[12px] text-[#4E5751]"
                  >
                    {c.url}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => onDelete(c)}
                  aria-label={`Delete contract ${c.name}`}
                  title={`Delete ${c.name}`}
                  className="flex w-9 shrink-0 items-center justify-center border-l border-[var(--rr-border)] text-[#4E5751] transition hover:bg-[#F2765B]/15 hover:text-[#8F2916] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--rr-graphite)]"
                >
                  <svg
                    viewBox="0 0 16 16"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    aria-hidden="true"
                    className="size-3.5"
                  >
                    <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" />
                  </svg>
                </button>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
