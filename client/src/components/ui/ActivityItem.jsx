import { Button } from "./Button";
import { formatDate } from "../../utils/formatters";

export function ActivityItem({ item, onView }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
      <div>
        <p className="text-sm font-semibold text-slate-700">
          {item.name || item.title}
        </p>
        <p className="mt-1 text-xs text-slate-400">
          {formatDate(item.timestamp)} · {item.result.summary.breaking} breaking
          · {item.result.summary.added} added
        </p>
      </div>
      <Button onClick={() => onView(item)}>View result</Button>
    </div>
  );
}
