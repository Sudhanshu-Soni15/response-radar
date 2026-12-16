import { NAV_ITEMS } from "../../app/navigation";
import { NavIcon } from "./NavIcon";

export function PrimaryNavigation({ page, onSelectPage }) {
  return (
    <nav
      aria-label="Primary navigation"
      className="hidden border-b border-[var(--rr-graphite)] bg-[var(--rr-graphite-secondary)] md:block"
    >
      <div className="mx-auto flex max-w-[1400px] items-center px-4 sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-0.5 overflow-x-auto lg:gap-1">
          {NAV_ITEMS.map((item) => {
            const isActive = page === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectPage(item.id)}
                aria-current={isActive ? "page" : undefined}
                className={`group flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-2.5 py-2.5 text-xs transition lg:gap-2 lg:px-3.5 lg:text-[13px] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--rr-radar-lime)] ${
                  isActive
                    ? "border-[var(--rr-radar-lime)] bg-[#1A2320] font-semibold text-[#FAF9F3]"
                    : "border-transparent font-medium text-[#B8C0BA] hover:bg-[#2D3935] hover:text-[#FAF9F3]"
                }`}
              >
                <NavIcon
                  name={item.icon}
                  className={`size-3.5 shrink-0 transition ${
                    isActive
                      ? "text-[var(--rr-radar-lime)]"
                      : "text-[#8B958E] group-hover:text-[#FAF9F3]"
                  }`}
                />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </nav>
  );
}
