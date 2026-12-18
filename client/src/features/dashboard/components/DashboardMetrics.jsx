export function DashboardMetrics({ stats }) {
  const metrics = [
    {
      label: "Total comparisons",
      value: stats.total,
      caption: "Saved records in active history",
      toneClass: "text-[var(--rr-graphite)]",
    },
    {
      label: "Breaking changes",
      value: stats.breaking,
      caption: "Removed required fields or type drift",
      toneClass: "text-[#B84531]",
    },
    {
      label: "Fields added",
      value: stats.added,
      caption: "New fields detected across snapshots",
      toneClass: "text-[var(--rr-graphite)]",
    },
  ];

  return (
    <section
      aria-label="Comparison metrics summary"
      className="grid grid-cols-1 divide-y divide-[var(--rr-border)] rounded-[6px] border border-[#C8C9BE] bg-[var(--rr-surface)] md:grid-cols-3 md:divide-x md:divide-y-0"
    >
      {metrics.map((metric) => (
        <div key={metric.label} className="flex flex-col justify-between px-6 py-5">
          <div className="font-mono text-[12px] font-semibold uppercase tracking-[0.07em] text-[#4E5751]">
            {metric.label}
          </div>
          <div
            className={`mt-2.5 font-mono text-[32px] font-semibold leading-none tracking-tight tabular-nums sm:text-[34px] ${metric.toneClass}`}
          >
            {metric.value}
          </div>
          <p className="mt-2.5 text-[13px] leading-[1.45] text-[#4E5751] sm:text-[14px]">
            {metric.caption}
          </p>
        </div>
      ))}
    </section>
  );
}
