export function JsonEditor({ title, value, onChange, tone }) {
  return (
    <div
      className={`overflow-hidden rounded-lg border border-slate-200 border-t-[3px] ${tone}`}
    >
      <div className="border-b border-slate-200 px-3 py-2">
        <b className="text-xs text-slate-700">{title}</b>
      </div>
      <textarea
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-label={title}
        spellCheck="false"
        className="block h-60 w-full resize-y bg-slate-50 p-4 font-mono text-xs leading-6 text-slate-700 outline-none"
      />
    </div>
  );
}
