import { useState } from "react";
import { MobileNavigation } from "../components/navigation/MobileNavigation";
import { PrimaryNavigation } from "../components/navigation/PrimaryNavigation";
import { TopBrandBar } from "../components/navigation/TopBrandBar";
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
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleSelectPage = (nextPage) => {
    setPage(nextPage);
    setMobileOpen(false);
  };

  return (
    <div className="flex min-h-screen flex-col bg-[var(--rr-signal-paper)] text-[var(--rr-graphite)]">
      <header className="sticky top-0 z-40">
        <TopBrandBar
          connection={connection}
          database={database}
          mobileOpen={mobileOpen}
          onToggleMobile={() => setMobileOpen((open) => !open)}
          onSelectPage={handleSelectPage}
          onHelp={onOpenHelp}
        />
        <PrimaryNavigation page={page} onSelectPage={handleSelectPage} />
        <MobileNavigation
          page={page}
          onSelectPage={handleSelectPage}
          mobileOpen={mobileOpen}
          onClose={() => setMobileOpen(false)}
          connection={connection}
          database={database}
        />
      </header>

      <main className="mx-auto w-full max-w-[1400px] min-w-0 flex-1 px-4 py-7 sm:px-6 lg:px-8 lg:py-9">
        {children}
      </main>

      {helpOpen && <HelpModal onClose={onCloseHelp} />}
    </div>
  );
}
