export function BrandMark({ className = "size-7" }) {
  return (
    <svg
      viewBox="0 0 28 28"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <rect
        x="1"
        y="1"
        width="26"
        height="26"
        rx="5"
        fill="#242E2B"
        stroke="#364440"
        strokeWidth="1"
      />
      <circle cx="14" cy="14" r="9.5" stroke="#45544F" strokeWidth="1" />
      <circle cx="14" cy="14" r="5.5" stroke="#5B6B65" strokeWidth="1" />
      <path d="M14 4.5v19M4.5 14h19" stroke="#313E3A" strokeWidth="1" />
      <path
        d="M14 14L21.4 8.2A9.3 9.3 0 0 1 23.3 14H14Z"
        fill="#D7F36B"
        fillOpacity="0.24"
      />
      <path
        d="M14 14L21.4 8.2"
        stroke="#D7F36B"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <circle cx="14" cy="14" r="1.75" fill="#D7F36B" />
      <circle cx="19.2" cy="10" r="1.3" fill="#FAF9F3" />
    </svg>
  );
}
