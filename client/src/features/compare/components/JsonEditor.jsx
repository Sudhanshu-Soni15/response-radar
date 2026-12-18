import { useId, useMemo } from "react";

function checkJsonSyntax(text) {
  if (!text || !text.trim()) {
    return { valid: false, reason: "Empty input" };
  }
  try {
    JSON.parse(text);
    return { valid: true };
  } catch {
    return { valid: false, reason: "Invalid syntax" };
  }
}

export function JsonEditor({
  title,
  fileName,
  role = "baseline",
  value,
  onChange,
  errorMessage = "",
}) {
  const inputId = useId();
  const syntax = useMemo(() => checkJsonSyntax(value), [value]);
  const lineCount = useMemo(
    () => (value ? value.split(/\r\n|\r|\n/).length : 0),
    [value],
  );
  const hasSubmitError = Boolean(errorMessage);
  const showErrorBorder = hasSubmitError || !syntax.valid;

  return (
    <div
      className={`min-w-0 overflow-hidden rounded-[6px] border bg-[#17211F] transition-colors ${
        showErrorBorder
          ? "border-[#F2765B] focus-within:ring-1 focus-within:ring-[#F2765B]"
          : "border-[#2D3936] focus-within:border-[var(--rr-radar-lime)] focus-within:ring-1 focus-within:ring-[var(--rr-radar-lime)]"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#34423E] bg-[#242E2B] px-4 py-2.5">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span
            aria-hidden="true"
            className={`inline-block size-2 shrink-0 rounded-full ${
              role === "latest"
                ? "bg-[var(--rr-radar-lime)]"
                : "bg-[#9BA49E]"
            }`}
          />
          <label
            htmlFor={inputId}
            className="text-[13px] font-semibold text-[#FAF9F3] sm:text-[14px]"
          >
            {title}
          </label>
          <span className="rounded-[3px] border border-[#3B4A45] bg-[#17211F] px-2 py-0.5 font-mono text-[12px] text-[#B8C0BA]">
            {fileName}
          </span>
        </div>

        <div className="flex items-center gap-3 font-mono text-[12px] tabular-nums">
          <span className="text-[#9BA49E]">
            {lineCount} {lineCount === 1 ? "line" : "lines"}
          </span>
          {syntax.valid ? (
            <span className="inline-flex items-center gap-1 text-[var(--rr-radar-lime)]">
              <svg
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
                className="size-3.5 shrink-0"
              >
                <path d="M3.5 8.5 6.5 11.5 12.5 5" />
              </svg>
              <span>Valid JSON</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-[#F2765B]">
              <svg
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                aria-hidden="true"
                className="size-3.5 shrink-0"
              >
                <circle cx="8" cy="8" r="6" />
                <path d="M8 5v3.5M8 11h.01" />
              </svg>
              <span>{syntax.reason}</span>
            </span>
          )}
        </div>
      </div>

      <textarea
        id={inputId}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-label={title}
        aria-invalid={showErrorBorder}
        spellCheck={false}
        className="block h-[260px] w-full resize-y overflow-auto bg-[#17211F] px-4 py-3.5 font-mono text-[13px] leading-[1.6] text-[#F0EFE7] placeholder-[#68716B] outline-none focus-visible:outline-none sm:h-[320px] sm:text-[13.5px] lg:h-[360px]"
      />

      {errorMessage && (
        <div
          role="alert"
          className="border-t border-[#F2765B]/50 bg-[#2C1814] px-4 py-2 font-mono text-[12px] leading-[1.45] text-[#FFD7CE]"
        >
          {errorMessage}
        </div>
      )}
    </div>
  );
}
