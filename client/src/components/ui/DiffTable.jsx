function DiffValue({ value }) {
  const text =
    value === undefined
      ? "—"
      : typeof value === "object"
        ? JSON.stringify(value)
        : String(value);
  return (
    <td className="max-w-52 px-5 py-4">
      <code className="block truncate text-slate-600">{text}</code>
    </td>
  );
}

export function DiffTable({ changes }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[700px] text-left text-xs">
        <thead className="bg-slate-50 text-[10px] text-slate-400">
          <tr>
            <th className="px-5 py-3">PATH</th>
            <th className="px-5 py-3">PREVIOUS</th>
            <th className="px-5 py-3">NEW</th>
            <th className="px-5 py-3">SEVERITY</th>
          </tr>
        </thead>
        <tbody>
          {changes.map((change, i) => (
            <tr
              key={`${change.path}-${i}`}
              className="border-t border-slate-100"
            >
              <td className="px-5 py-4">
                <code className="rounded bg-teal-50 px-1.5 py-1 text-teal-700">
                  {change.path}
                </code>
                <small className="mt-2 block text-slate-400">
                  {change.message}
                </small>
              </td>
              <DiffValue value={change.previousValue} />
              <DiffValue value={change.newValue} />
              <td className="px-5 py-4">
                <span
                  className={
                    change.severity === "breaking"
                      ? "text-rose-600"
                      : "text-emerald-700"
                  }
                >
                  {change.severity}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
