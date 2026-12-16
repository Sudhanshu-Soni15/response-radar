import { Card } from "./Card";

export function Stat({ label, value }) {
  return (
    <Card className="p-5">
      <span className="text-xs font-bold text-slate-500">{label}</span>
      <strong className="mt-2 block text-2xl text-teal-600">{value}</strong>
    </Card>
  );
}
