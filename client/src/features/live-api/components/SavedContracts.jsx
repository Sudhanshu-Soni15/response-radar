import { Card } from "../../../components/ui/Card";

export function SavedContracts({ contracts, onLoad, onDelete }) {
  if (!contracts.length) return null;

  return (
    <Card className="mb-6 p-4 sm:p-5">
      <h3 className="mb-3 text-[10px] font-extrabold tracking-[.16em] text-slate-500">
        SAVED CONTRACTS
      </h3>
      <div className="flex flex-wrap gap-2">
        {contracts.map((c) => (
          <div key={c.id} className="group relative">
            <button
              onClick={() => onLoad(c)}
              className="rounded-lg border border-slate-200 px-3 py-2 text-left text-xs transition hover:border-teal-400 hover:bg-teal-50"
            >
              <strong className="block text-slate-700">{c.name}</strong>
              <span className="block max-w-48 truncate text-[10px] text-slate-400">
                {c.url}
              </span>
            </button>
            <button
              onClick={() => onDelete(c)}
              className="absolute -right-1.5 -top-1.5 hidden size-5 items-center justify-center rounded-full bg-rose-500 text-[10px] font-bold text-white group-hover:flex"
              title="Delete contract"
            >
              ×
            </button>
          </div>
        ))}
      </div>
    </Card>
  );
}
