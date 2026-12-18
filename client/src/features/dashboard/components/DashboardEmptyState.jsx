export function DashboardEmptyState({ onCompare }) {
  return (
    <section
      aria-label="No comparisons recorded"
      className="rounded-[6px] border border-[#C8C9BE] bg-[var(--rr-surface)] px-6 py-12 text-center"
    >
      <div className="mx-auto flex size-20 items-center justify-center">
        <svg
          viewBox="0 0 88 88"
          fill="none"
          aria-hidden="true"
          className="size-20"
        >
          <circle
            cx="44"
            cy="44"
            r="38"
            fill="#F0EFE7"
            stroke="#C8C9BE"
            strokeWidth="1.25"
          />
          <circle
            cx="44"
            cy="44"
            r="26"
            stroke="#C8C9BE"
            strokeWidth="1.25"
            strokeDasharray="3 3"
          />
          <circle cx="44" cy="44" r="14" stroke="#9EA297" strokeWidth="1.25" />
          <path d="M44 6v76M6 44h76" stroke="#D8D9CF" strokeWidth="1" />
          <path
            d="M44 44L70.5 21.8A34.5 34.5 0 0 1 78.5 44H44Z"
            fill="#D7F36B"
            fillOpacity="0.4"
          />
          <path
            d="M44 44L70.5 21.8"
            stroke="#17211F"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <circle cx="44" cy="44" r="2.75" fill="#17211F" />
          <circle
            cx="63"
            cy="28"
            r="3.5"
            fill="#D7F36B"
            stroke="#17211F"
            strokeWidth="1.5"
          />
        </svg>
      </div>
      <h2 className="mt-4 text-[18px] font-semibold leading-[1.35] text-[var(--rr-graphite)]">
        No signals detected yet
      </h2>
      <p className="mx-auto mt-2 max-w-md text-[15px] leading-[1.55] text-[#4E5751]">
        Run your first response comparison to begin tracking API contract
        changes.
      </p>
      <div className="mt-6">
        <button
          type="button"
          onClick={onCompare}
          className="inline-flex min-h-[42px] items-center justify-center rounded-[4px] border border-[var(--rr-graphite)] bg-[var(--rr-radar-lime)] px-5 py-2 text-[13px] font-semibold text-[var(--rr-graphite)] transition hover:bg-[#CCE85E] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--rr-graphite)] sm:text-[14px]"
        >
          Create your first comparison
        </button>
      </div>
    </section>
  );
}
