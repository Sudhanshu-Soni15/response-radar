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
      toneClass: "text-[var(--rr-signal-coral)]",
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
      className="grid grid-cols-1 divide-y divide-[var(--rr-border)] rounded-[6px] border border-[var(--rr-border)] bg-[var(--rr-surface)] md:grid-cols-3 md:divide-x md:divide-y-0"
    >
      {metrics.map((metric) => (
        <div key={metric.label} className="px-5 py-4">
          <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--rr-muted)]">
            {metric.label}
          </div>
          <div
            className={`mt-2 font-mono text-[28px] font-semibold leading-none tracking-tight tabular-nums ${metric.toneClass}`}
          >
            {metric.value}
          </div>
          <p className="mt-2 text-xs text-[var(--rr-muted)]">
            {metric.caption}
          </p>
        </div>
      ))}
    </section>
  );
}
