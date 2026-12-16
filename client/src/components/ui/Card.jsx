export function Card({ children, className = "" }) {
  return (
    <section
      className={`rounded-xl border border-slate-200 bg-white shadow-[0_8px_24px_rgba(38,77,103,.06)] ${className}`}
    >
      {children}
    </section>
  );
}
