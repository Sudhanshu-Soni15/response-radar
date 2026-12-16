import { Sidebar } from "../components/navigation/Sidebar";
import { HelpModal } from "../components/ui/Modal";

export function AppShell({
  page,
  setPage,
  connection,
  database,
  helpOpen,
  onOpenHelp,
  onCloseHelp,
  children,
}) {
  return (
    <div className="min-h-screen bg-slate-50 lg:flex">
      <Sidebar
        page={page}
        setPage={setPage}
        connection={connection}
        database={database}
        onHelp={onOpenHelp}
      />
      <main className="min-w-0 flex-1 px-4 py-7 sm:px-7 lg:ml-60 lg:px-12 lg:py-11">
        {children}
      </main>
      {helpOpen && <HelpModal onClose={onCloseHelp} />}
    </div>
  );
}
