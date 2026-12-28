export function NavIcon({ name, className = "size-3.5 shrink-0" }) {
  const props = {
    viewBox: "0 0 16 16",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.4",
    strokeLinecap: "round",
    strokeLinejoin: "round",
    "aria-hidden": true,
    className,
  };

  switch (name) {
    case "dashboard":
      return (
        <svg {...props}>
          <rect x="2" y="2" width="5" height="5" rx="0.75" />
          <rect x="9" y="2" width="5" height="3.5" rx="0.75" />
          <rect x="9" y="7.5" width="5" height="6.5" rx="0.75" />
          <rect x="2" y="9" width="5" height="5" rx="0.75" />
        </svg>
      );
    case "endpoints":
      return (
        <svg {...props}>
          <circle cx="4" cy="4.5" r="1.5" />
          <circle cx="4" cy="11.5" r="1.5" />
          <path d="M7 4.5h6.5M7 11.5h6.5M4 6v4" />
        </svg>
      );
    case "compare":
      return (
        <svg {...props}>
          <rect x="2" y="2.5" width="5" height="11" rx="0.75" />
          <rect x="9" y="2.5" width="5" height="11" rx="0.75" />
          <path d="M7 8h2" />
        </svg>
      );
    case "live-api":
      return (
        <svg {...props}>
          <path d="M2.5 8h3l1.5-4 2 8 1.5-4h3" />
        </svg>
      );
    case "test-suites":
      return (
        <svg {...props}>
          <path d="M4 3.5l8 4.5-8 4.5V3.5Z" />
          <path d="M13 3.5v9" />
        </svg>
      );
    case "performance":
      return (
        <svg {...props}>
          <path d="M2.5 12.5h11" />
          <path d="M3 10l3.2-3.5 2.6 2 4.2-5" />
          <circle cx="13" cy="3.5" r="1" fill="currentColor" stroke="none" />
        </svg>
      );
    case "history":
      return (
        <svg {...props}>
          <circle cx="8" cy="8" r="5.5" />
          <path d="M8 5v3.2l2.2 1.3" />
        </svg>
      );
    case "settings":
      return (
        <svg {...props}>
          <path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11" />
          <circle cx="5.5" cy="4.5" r="1.25" fill="var(--rr-graphite-secondary)" />
          <circle cx="10.5" cy="8" r="1.25" fill="var(--rr-graphite-secondary)" />
          <circle cx="6.5" cy="11.5" r="1.25" fill="var(--rr-graphite-secondary)" />
        </svg>
      );
    default:
      return null;
  }
}
