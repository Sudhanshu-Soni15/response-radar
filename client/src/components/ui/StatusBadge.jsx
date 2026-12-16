const STATUS_BG = {
  passed: "bg-emerald-50 border-emerald-200 text-emerald-700",
  failed: "bg-rose-50 border-rose-200 text-rose-700",
  warning: "bg-amber-50 border-amber-200 text-amber-700",
  skipped: "bg-slate-50 border-slate-200 text-slate-500",
  running: "bg-sky-50 border-sky-200 text-sky-700",
};

const STATUS_ICON = {
  passed: "✓",
  failed: "✗",
  warning: "⚠",
  skipped: "—",
  running: "…",
};

export function StatusBadge({ status }) {
  return (
    <span
      className={`rounded border px-2 py-0.5 text-[10px] font-bold uppercase ${STATUS_BG[status] || STATUS_BG.skipped}`}
    >
      {STATUS_ICON[status] || "?"} {status}
    </span>
  );
}
