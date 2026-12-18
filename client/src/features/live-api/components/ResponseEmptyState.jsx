export function ResponseEmptyState({ loading, url }) {
  return (
    <section
      aria-label="Response inspector placeholder"
      className="rounded-[6px] border border-[#C8C9BE] bg-[var(--rr-surface)] px-6 py-10 text-center"
    >
      {loading ? (
        <div
          role="status"
          aria-live="polite"
          className="mx-auto max-w-md space-y-3"
        >
          <div className="mx-auto flex size-12 items-center justify-center rounded-[4px] border border-[#2D3936] bg-[var(--rr-graphite)]">
            <span
              aria-hidden="true"
              className="inline-block size-3 animate-pulse rounded-full bg-[var(--rr-radar-lime)]"
            />
          </div>
          <h3 className="text-[17px] font-semibold text-[var(--rr-graphite)]">
            Executing GET request via proxy…
          </h3>
          <p className="break-all font-mono text-[12px] text-[#4E5751]">
            {url}
          </p>
        </div>
      ) : (
        <div className="mx-auto max-w-md">
          <div className="mx-auto flex size-16 items-center justify-center">
            <svg
              viewBox="0 0 64 64"
              fill="none"
              aria-hidden="true"
              className="size-16"
            >
              <rect
                x="6"
                y="10"
                width="52"
                height="44"
                rx="4"
                fill="#F0EFE7"
                stroke="#C8C9BE"
                strokeWidth="1.25"
              />
              <path d="M6 21h52" stroke="#D8D9CF" strokeWidth="1.25" />
              <circle cx="14" cy="15.5" r="2" fill="#9EA297" />
              <circle cx="21" cy="15.5" r="2" fill="#9EA297" />
              <path
                d="M15 35h10l4-8 5 16 4-8h11"
                stroke="#17211F"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="49" cy="35" r="2.75" fill="#D7F36B" stroke="#17211F" strokeWidth="1.25" />
            </svg>
          </div>
          <h3 className="mt-3 text-[17px] font-semibold text-[var(--rr-graphite)] sm:text-[18px]">
            No live response captured yet
          </h3>
          <p className="mt-1.5 text-[14px] leading-[1.55] text-[#4E5751] sm:text-[15px]">
            Select a saved contract or enter an endpoint URL above, then send a
            GET request to inspect status, headers, and contract drift.
          </p>
        </div>
      )}
    </section>
  );
}
