import { formatDate } from "../../../utils/formatters";

function BreakingCell({ count }) {
  if (count > 0) {
    return (
      <span className="inline-block rounded-[3px] border border-[var(--rr-signal-coral)]/50 bg-[var(--rr-signal-coral)]/15 px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-[#9B2F18]">
        {count}
      </span>
    );
  }
  return (
    <span className="font-mono text-xs tabular-nums text-[var(--rr-muted)]">
      {count}
    </span>
  );
}

export function RecentActivityTable({ history, onView }) {
  const recent = history.slice(0, 5);

  return (
    <section
      aria-label="Recent comparison activity"
      className="overflow-hidden rounded-[6px] border border-[var(--rr-border)] bg-[var(--rr-surface)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--rr-border)] px-5 py-3.5">
        <div>
          <span className="block font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--rr-muted)]">
            02 / SIGNAL LOG
          </span>
          <h2 className="mt-0.5 text-sm font-semibold text-[var(--rr-graphite)]">
            Recent Activity
          </h2>
        </div>
        <span className="font-mono text-[11px] tabular-nums text-[var(--rr-muted)]">
          Showing {recent.length} of {history.length}
        </span>
      </div>

      {/* Desktop tabular view */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="border-b border-[var(--rr-border)] bg-[var(--rr-sunken)]/60 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--rr-muted)]">
            <tr>
              <th className="px-5 py-2.5 font-semibold">Comparison</th>
              <th className="px-4 py-2.5 font-semibold">Source</th>
              <th className="px-4 py-2.5 text-right font-semibold">Breaking</th>
              <th className="px-4 py-2.5 text-right font-semibold">Added</th>
              <th className="px-4 py-2.5 font-semibold">Timestamp</th>
              <th className="px-5 py-2.5 text-right font-semibold">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--rr-border)]">
            {recent.map((item) => {
              const title = item.name || item.title || "Untitled comparison";
              const source =
                typeof item.source === "string" && item.source.trim()
                  ? item.source.trim()
                  : "Unspecified";
              const breaking = item.result?.summary?.breaking ?? 0;
              const added = item.result?.summary?.added ?? 0;
              const timestamp = item.timestamp
                ? formatDate(item.timestamp)
                : "—";

              return (
                <tr
                  key={item.id}
                  className="transition-colors hover:bg-[var(--rr-signal-paper)]/60"
                >
                  <td className="max-w-[260px] px-5 py-3.5 lg:max-w-[360px]">
                    <span
                      title={title}
                      className="block truncate font-medium text-[var(--rr-graphite)]"
                    >
                      {title}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3.5">
                    <span className="inline-block rounded-[3px] border border-[var(--rr-border)] bg-[var(--rr-signal-paper)] px-2 py-0.5 font-mono text-[11px] text-[var(--rr-graphite-secondary)]">
                      {source}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3.5 text-right">
                    <BreakingCell count={breaking} />
                  </td>
                  <td className="whitespace-nowrap px-4 py-3.5 text-right">
                    <span
                      className={`font-mono text-xs tabular-nums ${
                        added > 0
                          ? "font-medium text-[var(--rr-graphite)]"
                          : "text-[var(--rr-muted)]"
                      }`}
                    >
                      {added}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3.5 font-mono text-[11px] tabular-nums text-[var(--rr-muted)]">
                    {timestamp}
                  </td>
                  <td className="whitespace-nowrap px-5 py-3.5 text-right">
                    <button
                      type="button"
                      onClick={() => onView(item)}
                      className="rounded-[4px] border border-[var(--rr-border)] bg-[var(--rr-surface)] px-3 py-1.5 text-xs font-medium text-[var(--rr-graphite)] transition hover:border-[var(--rr-graphite)] hover:bg-[var(--rr-sunken)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--rr-graphite)]"
                    >
                      View Result
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile stacked view */}
      <div className="divide-y divide-[var(--rr-border)] md:hidden">
        {recent.map((item) => {
          const title = item.name || item.title || "Untitled comparison";
          const source =
            typeof item.source === "string" && item.source.trim()
              ? item.source.trim()
              : "Unspecified";
          const breaking = item.result?.summary?.breaking ?? 0;
          const added = item.result?.summary?.added ?? 0;
          const timestamp = item.timestamp ? formatDate(item.timestamp) : "—";

          return (
            <div key={item.id} className="space-y-2.5 px-4 py-3.5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-[var(--rr-graphite)]">
                    {title}
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] tabular-nums text-[var(--rr-muted)]">
                    {timestamp}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onView(item)}
                  className="shrink-0 rounded-[4px] border border-[var(--rr-border)] bg-[var(--rr-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--rr-graphite)] transition hover:border-[var(--rr-graphite)] hover:bg-[var(--rr-sunken)]"
                >
                  View Result
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-[3px] border border-[var(--rr-border)] bg-[var(--rr-signal-paper)] px-2 py-0.5 font-mono text-[11px] text-[var(--rr-graphite-secondary)]">
                  {source}
                </span>
                <span className="font-mono text-[11px] tabular-nums text-[var(--rr-muted)]">
                  Breaking: <BreakingCell count={breaking} />
                </span>
                <span className="font-mono text-[11px] tabular-nums text-[var(--rr-muted)]">
                  Added:{" "}
                  <strong className="font-medium text-[var(--rr-graphite)]">
                    {added}
                  </strong>
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
