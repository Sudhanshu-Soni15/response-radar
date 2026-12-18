import { formatDate } from "../../../utils/formatters";

function getComparisonDisplayName(item) {
  const raw =
    (typeof item?.name === "string" && item.name.trim()) ||
    (typeof item?.title === "string" && item.title.trim()) ||
    "";
  if (!raw) {
    return { displayName: "Untitled comparison", rawName: "Untitled comparison" };
  }

  if (item?.timestamp) {
    try {
      const formattedTs = formatDate(item.timestamp);
      const exactSuffix = ` · ${formattedTs}`;
      if (raw.endsWith(exactSuffix)) {
        const stripped = raw.slice(0, -exactSuffix.length).trim();
        if (stripped) return { displayName: stripped, rawName: raw };
      }
    } catch {
      // Ignore invalid timestamps and fall through to tail parsing
    }
  }

  const sepIndex = raw.lastIndexOf(" · ");
  if (sepIndex > 0) {
    const normalizedTail = raw
      .slice(sepIndex + 3)
      .replace(/[\u202f\u00a0]/g, " ")
      .trim()
      .replace(/\s+at\s+/i, " ");
    const looksLikeFormattedDate =
      /^(?:[A-Za-z]{3,9}\s+\d{1,2}|\d{1,2}\s+[A-Za-z]{3,9}),?\s+\d{4}(?:,?\s+|\s+)\d{1,2}:\d{2}(?:\s*[AP]M)?$/i.test(
        normalizedTail,
      );
    if (looksLikeFormattedDate && Number.isFinite(Date.parse(normalizedTail))) {
      const stripped = raw.slice(0, sepIndex).trim();
      if (stripped) return { displayName: stripped, rawName: raw };
    }
  }

  return { displayName: raw, rawName: raw };
}

function BreakingBadge({ count }) {
  if (count > 0) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-[3px] border border-[#B84531]/45 bg-[#F2765B]/15 px-2.5 py-0.5 font-mono text-[13px] font-semibold tabular-nums text-[#8F2916]">
        <span
          aria-hidden="true"
          className="inline-block size-1.5 shrink-0 rotate-45 bg-[#B84531]"
        />
        <span>{count}</span>
      </span>
    );
  }
  return (
    <span className="font-mono text-[14px] tabular-nums text-[#4E5751]">
      {count}
    </span>
  );
}

function AddedValue({ count }) {
  return (
    <span
      className={`font-mono text-[14px] tabular-nums ${
        count > 0
          ? "font-semibold text-[var(--rr-graphite)]"
          : "text-[#4E5751]"
      }`}
    >
      {count}
    </span>
  );
}

function SourcePill({ source }) {
  return (
    <span className="inline-block rounded-[3px] border border-[#C8C9BE] bg-[var(--rr-signal-paper)] px-2.5 py-0.5 font-mono text-[12px] font-medium text-[var(--rr-graphite)] sm:text-[13px]">
      {source}
    </span>
  );
}

function ViewResultButton({ onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex min-h-[38px] items-center justify-center rounded-[4px] border border-[#BFC2B6] bg-[var(--rr-surface)] px-3.5 py-1.5 text-[13px] font-semibold text-[var(--rr-graphite)] transition hover:border-[var(--rr-graphite)] hover:bg-[var(--rr-sunken)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--rr-graphite)] sm:text-[14px]"
    >
      View Result
    </button>
  );
}

export function RecentActivityTable({ history, onView }) {
  const recent = history.slice(0, 5);
  const rows = recent.map((item) => {
    const { displayName, rawName } = getComparisonDisplayName(item);
    const source =
      typeof item.source === "string" && item.source.trim()
        ? item.source.trim()
        : "Unspecified";
    const breaking = item.result?.summary?.breaking ?? 0;
    const added = item.result?.summary?.added ?? 0;
    const timestamp = item.timestamp ? formatDate(item.timestamp) : "—";
    return { item, displayName, rawName, source, breaking, added, timestamp };
  });

  return (
    <section
      aria-label="Recent comparison activity"
      className="overflow-hidden rounded-[6px] border border-[#C8C9BE] bg-[var(--rr-surface)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--rr-border)] px-6 py-4">
        <div>
          <span className="block font-mono text-[12px] font-semibold uppercase tracking-[0.08em] text-[#4E5751]">
            02 / SIGNAL LOG
          </span>
          <h2 className="mt-1 text-[17px] font-semibold leading-[1.3] text-[var(--rr-graphite)] sm:text-[18px]">
            Recent Activity
          </h2>
        </div>
        <span className="font-mono text-[12px] font-medium tabular-nums text-[#4E5751] sm:text-[13px]">
          Showing {recent.length} of {history.length}
        </span>
      </div>

      {/* Wide Desktop: full 6-column table (1280px+, 1366px, 1440px) */}
      <div className="hidden xl:block">
        <table className="w-full table-fixed border-collapse text-left">
          <colgroup>
            <col className="w-[34%]" />
            <col className="w-[17%]" />
            <col className="w-[10%]" />
            <col className="w-[9%]" />
            <col className="w-[17%]" />
            <col className="w-[13%]" />
          </colgroup>
          <thead className="border-b border-[var(--rr-border)] bg-[var(--rr-sunken)]/70 font-mono text-[11px] uppercase tracking-[0.07em] text-[#4E5751] xl:text-[12px]">
            <tr>
              <th className="px-6 py-3 font-semibold">Comparison</th>
              <th className="px-4 py-3 font-semibold">Source</th>
              <th className="px-4 py-3 text-right font-semibold">Breaking</th>
              <th className="px-4 py-3 text-right font-semibold">Added</th>
              <th className="px-4 py-3 font-semibold">Timestamp</th>
              <th className="px-6 py-3 text-right font-semibold">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--rr-border)]">
            {rows.map(
              ({
                item,
                displayName,
                rawName,
                source,
                breaking,
                added,
                timestamp,
              }) => (
                <tr
                  key={item.id}
                  className="transition-colors hover:bg-[var(--rr-signal-paper)]/70"
                >
                  <td className="px-6 py-4">
                    <span
                      title={rawName}
                      className="block truncate text-[14px] font-semibold leading-[1.45] text-[var(--rr-graphite)]"
                    >
                      {displayName}
                    </span>
                  </td>
                  <td className="px-4 py-4">
                    <SourcePill source={source} />
                  </td>
                  <td className="whitespace-nowrap px-4 py-4 text-right">
                    <BreakingBadge count={breaking} />
                  </td>
                  <td className="whitespace-nowrap px-4 py-4 text-right">
                    <AddedValue count={added} />
                  </td>
                  <td className="whitespace-nowrap px-4 py-4 font-mono text-[12px] tabular-nums text-[#4E5751] xl:text-[13px]">
                    {timestamp}
                  </td>
                  <td className="whitespace-nowrap px-6 py-4 text-right">
                    <ViewResultButton onClick={() => onView(item)} />
                  </td>
                </tr>
              ),
            )}
          </tbody>
        </table>
      </div>

      {/* Tablet & Medium Laptop: compact 5-column layout (768px – 1279px) */}
      <div className="hidden overflow-x-auto md:block xl:hidden">
        <table className="w-full border-collapse text-left">
          <thead className="border-b border-[var(--rr-border)] bg-[var(--rr-sunken)]/70 font-mono text-[11px] uppercase tracking-[0.07em] text-[#4E5751]">
            <tr>
              <th className="px-5 py-3 font-semibold">Comparison</th>
              <th className="px-4 py-3 text-right font-semibold">Breaking</th>
              <th className="px-4 py-3 text-right font-semibold">Added</th>
              <th className="px-4 py-3 font-semibold">Timestamp</th>
              <th className="px-5 py-3 text-right font-semibold">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--rr-border)]">
            {rows.map(
              ({
                item,
                displayName,
                rawName,
                source,
                breaking,
                added,
                timestamp,
              }) => (
                <tr
                  key={item.id}
                  className="transition-colors hover:bg-[var(--rr-signal-paper)]/70"
                >
                  <td className="max-w-[300px] px-5 py-4">
                    <span
                      title={rawName}
                      className="block truncate text-[14px] font-semibold leading-[1.45] text-[var(--rr-graphite)]"
                    >
                      {displayName}
                    </span>
                    <span className="mt-1.5 inline-block">
                      <SourcePill source={source} />
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-4 py-4 text-right">
                    <BreakingBadge count={breaking} />
                  </td>
                  <td className="whitespace-nowrap px-4 py-4 text-right">
                    <AddedValue count={added} />
                  </td>
                  <td className="whitespace-nowrap px-4 py-4 font-mono text-[12px] tabular-nums text-[#4E5751]">
                    {timestamp}
                  </td>
                  <td className="whitespace-nowrap px-5 py-4 text-right">
                    <ViewResultButton onClick={() => onView(item)} />
                  </td>
                </tr>
              ),
            )}
          </tbody>
        </table>
      </div>

      {/* Mobile: stacked comparison records (< 768px) */}
      <div className="divide-y divide-[var(--rr-border)] md:hidden">
        {rows.map(
          ({
            item,
            displayName,
            rawName,
            source,
            breaking,
            added,
            timestamp,
          }) => (
            <div key={item.id} className="space-y-3 px-4 py-4">
              <div className="space-y-1">
                <p
                  title={rawName}
                  className="break-words text-[15px] font-semibold leading-[1.4] text-[var(--rr-graphite)]"
                >
                  {displayName}
                </p>
                <p className="font-mono text-[12px] tabular-nums text-[#4E5751]">
                  {timestamp}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5 text-[13px]">
                  <SourcePill source={source} />
                  <span className="font-mono text-[12px] font-medium tabular-nums text-[#4E5751]">
                    Breaking: <BreakingBadge count={breaking} />
                  </span>
                  <span className="font-mono text-[12px] font-medium tabular-nums text-[#4E5751]">
                    Added: <AddedValue count={added} />
                  </span>
                </div>
                <ViewResultButton onClick={() => onView(item)} />
              </div>
            </div>
          ),
        )}
      </div>
    </section>
  );
}
