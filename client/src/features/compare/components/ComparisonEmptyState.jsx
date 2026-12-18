export function ComparisonEmptyState() {
  return (
    <div className="rounded-[6px] border border-[#C8C9BE] bg-[var(--rr-surface)] px-6 py-10 text-center">
      <div className="mx-auto flex items-center justify-center">
        <svg
          viewBox="0 0 112 68"
          fill="none"
          aria-hidden="true"
          className="h-[60px] w-[100px]"
        >
          <rect
            x="4"
            y="8"
            width="42"
            height="52"
            rx="4"
            fill="#F0EFE7"
            stroke="#C8C9BE"
            strokeWidth="1.25"
          />
          <rect
            x="66"
            y="8"
            width="42"
            height="52"
            rx="4"
            fill="#F0EFE7"
            stroke="#C8C9BE"
            strokeWidth="1.25"
          />
          <path
            d="M12 20h26M12 29h18M12 38h24M12 47h14"
            stroke="#9EA297"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path
            d="M74 20h26M74 29h18M74 47h22"
            stroke="#9EA297"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path
            d="M74 38h24"
            stroke="#17211F"
            strokeWidth="2.25"
            strokeLinecap="round"
          />
          <path
            d="M46 34h20"
            stroke="#17211F"
            strokeWidth="1.5"
            strokeDasharray="3 3"
          />
          <circle
            cx="56"
            cy="34"
            r="5.5"
            fill="#D7F36B"
            stroke="#17211F"
            strokeWidth="1.5"
          />
        </svg>
      </div>
      <h3 className="mt-4 text-[18px] font-semibold leading-[1.35] text-[var(--rr-graphite)]">
        No comparison report yet
      </h3>
      <p className="mx-auto mt-2 max-w-md text-[15px] leading-[1.55] text-[#4E5751]">
        Load two JSON responses and run a comparison to inspect structural
        changes.
      </p>
    </div>
  );
}
