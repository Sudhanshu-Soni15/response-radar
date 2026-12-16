export function PageHeader({ eyebrow, title, text, action }) {
  return (
    <header className="mb-7 flex flex-col justify-between gap-4 sm:flex-row">
      <div>
        <div className="mb-2 text-[10px] font-extrabold tracking-[.16em] text-teal-600">
          {eyebrow}
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-[#17324a] sm:text-[28px]">
          {title}
        </h1>
        <p className="mt-2 text-sm text-slate-500">{text}</p>
      </div>
      {action}
    </header>
  );
}
