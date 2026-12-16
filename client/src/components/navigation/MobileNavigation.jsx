import { useEffect } from "react";
import { NAV_ITEMS } from "../../app/navigation";
import { NavIcon } from "./NavIcon";

export function MobileNavigation({
  page,
  onSelectPage,
  mobileOpen,
  onClose,
  connection,
  database,
}) {
  useEffect(() => {
    if (!mobileOpen) return;
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mobileOpen, onClose]);

  if (!mobileOpen) return null;

  return (
    <div
      id="mobile-primary-nav"
      className="border-b border-[var(--rr-graphite)] bg-[var(--rr-graphite-secondary)] md:hidden"
    >
      <nav aria-label="Mobile navigation" className="space-y-0.5 px-3 py-2.5">
        {NAV_ITEMS.map((item) => {
          const isActive = page === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectPage(item.id);
                onClose();
              }}
              aria-current={isActive ? "page" : undefined}
              className={`flex w-full items-center gap-3 rounded-[4px] border-l-[3px] px-3 py-2.5 text-left text-sm transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--rr-radar-lime)] ${
                isActive
                  ? "border-[var(--rr-radar-lime)] bg-[#1A2320] font-semibold text-[#FAF9F3]"
                  : "border-transparent text-[#B8C0BA] hover:bg-[#2D3935] hover:text-[#FAF9F3]"
              }`}
            >
              <NavIcon
                name={item.icon}
                className={`size-4 shrink-0 ${
                  isActive ? "text-[var(--rr-radar-lime)]" : "text-[#8B958E]"
                }`}
              />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
      <div className="border-t border-[#323E3A] px-4 py-2.5 font-mono text-[11px] text-[#9BA49E]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>Backend: {connection}</span>
          <span>MongoDB: {database}</span>
        </div>
      </div>
    </div>
  );
}
