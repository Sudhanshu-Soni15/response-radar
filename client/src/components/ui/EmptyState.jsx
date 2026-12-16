export function EmptyState({ title, text, action }) {
  return (
    <div className="p-10 text-center">
      <h3 className="text-sm font-bold text-slate-700">{title}</h3>
      <p className="mt-2 text-xs text-slate-500">{text}</p>
      <div className="mt-4">{action}</div>
    </div>
  );
}
