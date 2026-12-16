import { NAV_ITEMS } from "../../app/navigation";

export function Sidebar({ page, setPage, connection, database, onHelp }) {
  return (
    <aside className="bg-[#102b43] px-3 py-4 text-slate-300 lg:fixed lg:inset-y-0 lg:left-0 lg:flex lg:w-60 lg:flex-col lg:px-4 lg:py-7">
      <div className="flex items-center justify-between lg:block">
        <button
          onClick={() => setPage("Dashboard")}
          className="flex items-center gap-2 px-2 text-lg font-bold text-white"
        >
          <span className="grid size-8 place-items-center rounded-lg bg-gradient-to-br from-teal-300 to-sky-500 text-xl">
            ⌁
          </span>
          Response<span className="-ml-2 text-teal-300">Radar</span>
        </button>
        <span className="text-xs text-slate-400 lg:hidden">{connection}</span>
      </div>
      <nav className="mt-4 flex gap-1 overflow-x-auto lg:mt-9 lg:block">
        <span className="hidden px-3 pb-2 text-[10px] font-extrabold tracking-[.16em] text-slate-500 lg:block">
          WORKSPACE
        </span>
        {NAV_ITEMS.map(({ id, label, icon }) => (
          <button
            key={id}
            onClick={() => setPage(id)}
            className={`flex shrink-0 items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition ${page === id ? "bg-[#1c425d] text-white shadow-[inset_3px_0_0_#36d4c8]" : "hover:bg-[#173850] hover:text-white"}`}
          >
            <span className="w-4 text-center">{icon}</span>
            {label}
          </button>
        ))}
      </nav>
      <div className="mt-4 flex items-center justify-between gap-3 border-t border-slate-600/40 pt-3 lg:mt-auto lg:block lg:border-0">
        <div className="hidden rounded-lg border border-[#28506a] bg-[#173850] p-3 lg:block">
          <strong className="block text-[11px] text-white">{connection}</strong>
          <small className="block pt-1 text-[10px] text-slate-400">
            {database}
          </small>
        </div>
        <button
          onClick={onHelp}
          className="text-sm text-slate-400 hover:text-white"
        >
          ? <span className="ml-1">Need help?</span>
        </button>
      </div>
    </aside>
  );
}
