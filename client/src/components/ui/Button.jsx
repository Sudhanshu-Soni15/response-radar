export function Button({ children, onClick, danger = false }) {
  return (
    <button
      onClick={onClick}
      className={`rounded-lg border px-3 py-2 text-xs font-bold ${danger ? "border-rose-200 text-rose-600 hover:bg-rose-50" : "border-slate-200 text-slate-600 hover:border-teal-400 hover:bg-teal-50"}`}
    >
      {children}
    </button>
  );
}
