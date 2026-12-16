import { Card } from "../../../components/ui/Card";

export function PerformanceStat({ label, value, note, tone = "teal" }) {
  const color =
    tone === "rose"
      ? "text-rose-600"
      : tone === "amber"
        ? "text-amber-600"
        : tone === "slate"
          ? "text-slate-600"
          : "text-teal-600";
  return (
    <Card className="p-4">
      <span className="text-xs font-bold text-slate-500">{label}</span>
      <strong className={`mt-2 block text-2xl ${color}`}>{value}</strong>
      <span className="mt-1 block text-[10px] text-slate-400">{note}</span>
    </Card>
  );
}
