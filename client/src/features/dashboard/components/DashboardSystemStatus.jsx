function StatusMarker({ status, connectedValue, checkingValue }) {
  if (status === connectedValue) {
    return (
      <span
        aria-hidden="true"
        className="inline-block size-2.5 shrink-0 rounded-full border border-[var(--rr-graphite)] bg-[var(--rr-radar-lime)]"
      />
    );
  }
  if (checkingValue && status === checkingValue) {
    return (
      <span
        aria-hidden="true"
        className="inline-block size-2.5 shrink-0 rounded-[2px] border border-[#78350F] bg-amber-400"
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className="inline-block size-2.5 shrink-0 rotate-45 rounded-[1px] border border-[#7D2212] bg-[#B84531]"
    />
  );
}

export function DashboardSystemStatus({ connection, database, storage }) {
  return (
    <section
      aria-label="System connection and storage status"
      className="overflow-hidden rounded-[6px] border border-[#C8C9BE] bg-[var(--rr-surface)]"
    >
      <div className="border-b border-[var(--rr-border)] bg-[var(--rr-sunken)]/70 px-5 py-2.5">
        <span className="font-mono text-[12px] font-semibold uppercase tracking-[0.07em] text-[#4E5751]">
          03 / System &amp; Storage Telemetry
        </span>
      </div>
      <dl className="grid grid-cols-1 divide-y divide-[var(--rr-border)] md:grid-cols-3 md:divide-x md:divide-y-0">
        <div className="px-5 py-4">
          <dt className="font-mono text-[12px] font-semibold uppercase tracking-[0.06em] text-[#4E5751]">
            Backend Service
          </dt>
          <dd className="mt-1.5 flex items-center gap-2.5 font-mono text-[13px] font-medium leading-[1.4] text-[var(--rr-graphite)] sm:text-[14px]">
            <StatusMarker
              status={connection}
              connectedValue="Backend Connected"
              checkingValue="Checking"
            />
            <span>{connection}</span>
          </dd>
        </div>

        <div className="px-5 py-4">
          <dt className="font-mono text-[12px] font-semibold uppercase tracking-[0.06em] text-[#4E5751]">
            Database
          </dt>
          <dd className="mt-1.5 flex items-center gap-2.5 font-mono text-[13px] font-medium leading-[1.4] text-[var(--rr-graphite)] sm:text-[14px]">
            <StatusMarker
              status={database}
              connectedValue="Database Connected"
            />
            <span>{database}</span>
          </dd>
        </div>

        <div className="px-5 py-4">
          <dt className="font-mono text-[12px] font-semibold uppercase tracking-[0.06em] text-[#4E5751]">
            History Storage
          </dt>
          <dd className="mt-1.5 flex items-center gap-2.5 font-mono text-[13px] font-medium leading-[1.4] text-[var(--rr-graphite)] sm:text-[14px]">
            <span
              aria-hidden="true"
              className="inline-block size-2 shrink-0 border border-[var(--rr-graphite)] bg-[var(--rr-sunken)]"
            />
            <span>{storage}</span>
          </dd>
        </div>
      </dl>
    </section>
  );
}
