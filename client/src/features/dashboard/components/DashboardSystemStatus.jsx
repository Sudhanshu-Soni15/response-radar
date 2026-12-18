function StatusMarker({ status, connectedValue, checkingValue }) {
  const color =
    status === connectedValue
      ? "bg-[var(--rr-radar-lime)] border border-[var(--rr-graphite)]/40"
      : checkingValue && status === checkingValue
        ? "bg-amber-400"
        : "bg-[var(--rr-signal-coral)]";

  return (
    <span
      aria-hidden="true"
      className={`inline-block size-2 shrink-0 rounded-full ${color}`}
    />
  );
}

export function DashboardSystemStatus({ connection, database, storage }) {
  return (
    <section
      aria-label="System connection and storage status"
      className="rounded-[6px] border border-[var(--rr-border)] bg-[var(--rr-surface)]"
    >
      <div className="border-b border-[var(--rr-border)] bg-[var(--rr-sunken)]/55 px-4 py-2">
        <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--rr-muted)]">
          System &amp; Storage Telemetry
        </span>
      </div>
      <dl className="grid grid-cols-1 divide-y divide-[var(--rr-border)] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <div className="px-4 py-3">
          <dt className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--rr-muted)]">
            Backend service
          </dt>
          <dd className="mt-1 flex items-center gap-2 font-mono text-xs font-medium text-[var(--rr-graphite)]">
            <StatusMarker
              status={connection}
              connectedValue="Backend Connected"
              checkingValue="Checking"
            />
            <span>{connection}</span>
          </dd>
        </div>

        <div className="px-4 py-3">
          <dt className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--rr-muted)]">
            Database
          </dt>
          <dd className="mt-1 flex items-center gap-2 font-mono text-xs font-medium text-[var(--rr-graphite)]">
            <StatusMarker
              status={database}
              connectedValue="Database Connected"
            />
            <span>{database}</span>
          </dd>
        </div>

        <div className="px-4 py-3">
          <dt className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--rr-muted)]">
            History storage
          </dt>
          <dd className="mt-1 font-mono text-xs font-medium text-[var(--rr-graphite)]">
            {storage}
          </dd>
        </div>
      </dl>
    </section>
  );
}
