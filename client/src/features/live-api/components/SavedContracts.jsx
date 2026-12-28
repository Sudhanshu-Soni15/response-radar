import { useMemo } from "react";
import {
  buildDuplicateCounts,
  getEndpointId,
  hasApprovedBaseline,
  isDuplicateEndpoint,
  isEndpointArchived,
} from "../../../utils/endpointRegistry";

export function SavedContracts({
  contracts,
  contractsLoading,
  contractsError,
  liveBaseline,
  onLoad,
}) {
  const activeContracts = useMemo(
    () => (Array.isArray(contracts) ? contracts.filter((c) => !isEndpointArchived(c)) : []),
    [contracts],
  );
  const archivedCount = Array.isArray(contracts)
    ? contracts.length - activeContracts.length
    : 0;
  const duplicateCounts = useMemo(
    () => buildDuplicateCounts(contracts),
    [contracts],
  );

  return (
    <section
      aria-label="Registered active endpoints"
      className="rounded-[6px] border border-[#C8C9BE] bg-[var(--rr-surface)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--rr-border)] px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="text-[15px] font-semibold text-[var(--rr-graphite)] sm:text-[16px]">
            Active Endpoints
          </h2>
          <span className="rounded-[3px] border border-[#C8C9BE] bg-[var(--rr-signal-paper)] px-2 py-0.5 font-mono text-[12px] font-semibold tabular-nums text-[var(--rr-graphite)]">
            {activeContracts.length}
          </span>
          {archivedCount > 0 && (
            <span className="font-mono text-[11px] text-[#68716B]">
              {archivedCount} archived hidden (manage in Endpoints)
            </span>
          )}
        </div>
        {contractsLoading && (
          <span className="font-mono text-[12px] text-[#4E5751]">
            Loading endpoints…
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

      {activeContracts.length === 0 ? (
        <div className="px-5 py-5 text-[14px] text-[#4E5751]">
          {contractsLoading
            ? "Loading endpoints…"
            : "No active endpoints yet. Register an endpoint in the Endpoints tab or fetch a URL below and save a baseline."}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 sm:p-5">
          {activeContracts.map((c) => {
            const id = getEndpointId(c);
            const selectedId = liveBaseline?.endpointId || liveBaseline?.contractId || liveBaseline?.id || null;
            const isSelected = Boolean(selectedId && selectedId === id);
            const ruleCount = Array.isArray(c.validationRules)
              ? c.validationRules.length
              : 0;
            const approved = hasApprovedBaseline(c);
            const duplicate = isDuplicateEndpoint(c, duplicateCounts);

            return (
              <button
                key={id}
                type="button"
                onClick={() => onLoad(c)}
                aria-pressed={isSelected}
                className={`flex min-w-0 flex-col rounded-[4px] border px-3.5 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--rr-graphite)] ${
                  isSelected
                    ? "border-[var(--rr-graphite)] bg-[#EEF5D3]/50 ring-1 ring-[var(--rr-graphite)]"
                    : "border-[#D8D9CF] bg-[var(--rr-signal-paper)]/65 hover:border-[#9EA297] hover:bg-[var(--rr-sunken)]/70"
                }`}
              >
                <div className="flex w-full items-center justify-between gap-2">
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
                  className="mt-1 block w-full truncate font-mono text-[12px] text-[#4E5751]"
                >
                  {c.url}
                </span>

                <div className="mt-1.5 flex w-full flex-wrap items-center gap-1.5 font-mono text-[10px] text-[#68716B]">
                  <span className="truncate" title={id}>
                    ID: {id}
                  </span>
                  {duplicate && (
                    <span className="rounded-[2px] border border-[#D97706]/50 bg-[#FEF3C7] px-1 py-0.5 font-semibold text-[#78350F]">
                      Duplicate URL
                    </span>
                  )}
                  {!approved && (
                    <span className="rounded-[2px] border border-[#C8C9BE] bg-[var(--rr-surface)] px-1 py-0.5 text-[#4E5751]">
                      No baseline
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
