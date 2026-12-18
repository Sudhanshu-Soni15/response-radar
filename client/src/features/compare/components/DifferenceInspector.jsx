import { useState } from "react";
import { ComparisonEmptyState } from "./ComparisonEmptyState";

function getChangeMeta(change) {
  const isBreaking = change.severity === "breaking";
  if (change.kind === "added") {
    return {
      label: "Field added",
      glyph: "+",
      pillClass: "border-[#96B332] bg-[#EEF5D3] text-[#2B3D05]",
      accentBorder: "border-l-[#96B332]",
    };
  }
  if (change.kind === "type_changed") {
    return {
      label: "Type changed",
      glyph: "⇄",
      pillClass: "border-[#B84531]/45 bg-[#F2765B]/15 text-[#8F2916]",
      accentBorder: "border-l-[#B84531]",
    };
  }
  if (change.kind === "removed" && !isBreaking) {
    return {
      label: "Optional field removed",
      glyph: "−",
      pillClass: "border-[#D97706]/50 bg-[#FEF3C7] text-[#78350F]",
      accentBorder: "border-l-[#D97706]",
    };
  }
  if (change.kind === "removed") {
    return {
      label: "Field removed",
      glyph: "−",
      pillClass: "border-[#B84531]/45 bg-[#F2765B]/15 text-[#8F2916]",
      accentBorder: "border-l-[#B84531]",
    };
  }
  return {
    label: change.kind || "Changed",
    glyph: "•",
    pillClass: isBreaking
      ? "border-[#B84531]/45 bg-[#F2765B]/15 text-[#8F2916]"
      : "border-[#96B332]/70 bg-[#EEF5D3] text-[#2B3D05]",
    accentBorder: isBreaking ? "border-l-[#B84531]" : "border-l-[#96B332]",
  };
}

function SeverityPill({ severity }) {
  const isBreaking = severity === "breaking";
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-[3px] border px-2.5 py-0.5 font-mono text-[12px] font-semibold uppercase tracking-[0.04em] ${
        isBreaking
          ? "border-[#B84531]/45 bg-[#F2765B]/15 text-[#8F2916]"
          : "border-[#96B332]/75 bg-[#EEF5D3] text-[#2B3D05]"
      }`}
    >
      <span
        aria-hidden="true"
        className={`inline-block size-1.5 shrink-0 ${
          isBreaking
            ? "rotate-45 bg-[#B84531]"
            : "rounded-full bg-[#3D520A]"
        }`}
      />
      <span>{isBreaking ? "BREAKING" : "NON-BREAKING"}</span>
    </span>
  );
}

function InspectableValue({ value, emptyLabel = "—", tone = "neutral" }) {
  const [expanded, setExpanded] = useState(false);

  if (value === undefined) {
    return (
      <span className="font-mono text-[13px] text-[#68716B]">{emptyLabel}</span>
    );
  }

  const isComplex = typeof value === "object" && value !== null;
  const compactText = JSON.stringify(value);
  const prettyText = isComplex ? JSON.stringify(value, null, 2) : String(value);
  const isLong = compactText.length > 72 || isComplex;

  const boxClass =
    tone === "removed"
      ? "border-[#B84531]/30 bg-[#F2765B]/10 text-[#6F1E10]"
      : tone === "added"
        ? "border-[#96B332]/60 bg-[#EEF5D3]/60 text-[#233204]"
        : "border-[#D8D9CF] bg-[var(--rr-signal-paper)] text-[var(--rr-graphite)]";

  return (
    <div className="min-w-0 space-y-1.5">
      {expanded ? (
        <pre
          className={`max-h-56 overflow-auto rounded-[4px] border px-2.5 py-2 font-mono text-[12px] leading-[1.5] break-words whitespace-pre-wrap ${boxClass}`}
        >
          {prettyText}
        </pre>
      ) : (
        <code
          className={`block rounded-[4px] border px-2.5 py-1 font-mono text-[13px] leading-[1.45] break-all ${boxClass}`}
        >
          {isLong ? `${compactText.slice(0, 72)}…` : compactText}
        </code>
      )}
      {isLong && (
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="font-mono text-[12px] font-semibold text-[#4E5751] underline decoration-[#BFC2B6] underline-offset-2 transition hover:text-[var(--rr-graphite)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--rr-graphite)]"
        >
          {expanded ? "Collapse value" : "Inspect full value"}
        </button>
      )}
    </div>
  );
}

export function DifferenceInspector({ result, loading }) {
  if (loading) {
    return null;
  }

  if (!result) {
    return <ComparisonEmptyState />;
  }

  const changes = result.changes || [];

  if (changes.length === 0) {
    return (
      <section
        aria-label="Comparison result stable"
        className="rounded-[6px] border border-[#96B332] bg-[#EEF5D3]/60 px-6 py-6"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-[4px] border border-[#96B332] bg-[#FAF9F3] text-[#2B3D05]">
            <svg
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              className="size-4"
            >
              <path d="M3.5 8.5 6.5 11.5 12.5 5" />
            </svg>
          </div>
          <div>
            <h3 className="text-[17px] font-semibold leading-[1.35] text-[#253404] sm:text-[18px]">
              Structure unchanged
            </h3>
            <p className="mt-1 text-[14px] leading-[1.55] text-[#334707] sm:text-[15px]">
              No structural differences were detected between the baseline and
              latest snapshots. Field names and data types match cleanly.
            </p>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label="Detailed structural differences"
      className="overflow-hidden rounded-[6px] border border-[#C8C9BE] bg-[var(--rr-surface)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--rr-border)] px-5 py-4 sm:px-6">
        <div>
          <h3 className="text-[17px] font-semibold leading-[1.35] text-[var(--rr-graphite)] sm:text-[18px]">
            Detailed Differences
          </h3>
          <p className="mt-0.5 text-[13px] text-[#4E5751] sm:text-[14px]">
            Inspect path, change type, value transitions, and contract severity.
          </p>
        </div>
        <span className="rounded-[3px] border border-[#C8C9BE] bg-[var(--rr-signal-paper)] px-2.5 py-1 font-mono text-[12px] font-semibold tabular-nums text-[var(--rr-graphite)]">
          {changes.length} {changes.length === 1 ? "change" : "changes"}
        </span>
      </div>

      {/* Desktop inspector table (1024px+) */}
      <div className="hidden lg:block">
        <table className="w-full table-fixed border-collapse text-left">
          <colgroup>
            <col className="w-[35%]" />
            <col className="w-[24%]" />
            <col className="w-[24%]" />
            <col className="w-[17%]" />
          </colgroup>
          <thead className="border-b border-[var(--rr-border)] bg-[var(--rr-sunken)]/70 font-mono text-[12px] uppercase tracking-[0.07em] text-[#4E5751]">
            <tr>
              <th className="px-6 py-3 font-semibold">Path &amp; Change</th>
              <th className="px-4 py-3 font-semibold">Previous</th>
              <th className="px-4 py-3 font-semibold">New</th>
              <th className="px-6 py-3 text-right font-semibold">Severity</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--rr-border)]">
            {changes.map((change, index) => {
              const meta = getChangeMeta(change);
              const prevTone =
                change.kind === "removed" || change.kind === "type_changed"
                  ? "removed"
                  : "neutral";
              const nextTone =
                change.kind === "added" || change.kind === "type_changed"
                  ? "added"
                  : "neutral";

              return (
                <tr
                  key={`${change.path}-${change.kind}-${index}`}
                  className="align-top transition-colors hover:bg-[var(--rr-signal-paper)]/60"
                >
                  <td className="px-6 py-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-[3px] border px-2 py-0.5 font-mono text-[12px] font-semibold ${meta.pillClass}`}
                      >
                        <span aria-hidden="true">{meta.glyph}</span>
                        <span>{meta.label}</span>
                      </span>
                      {change.message && (
                        <span className="text-[13px] font-medium text-[#4E5751]">
                          {change.message}
                        </span>
                      )}
                    </div>
                    <code className="mt-2 inline-block max-w-full break-all rounded-[4px] border border-[var(--rr-border)] bg-[var(--rr-signal-paper)] px-2 py-1 font-mono text-[13px] font-semibold leading-[1.45] text-[var(--rr-graphite)]">
                      {change.path}
                    </code>
                  </td>
                  <td className="px-4 py-4">
                    <InspectableValue
                      value={change.previousValue}
                      tone={prevTone}
                    />
                  </td>
                  <td className="px-4 py-4">
                    <InspectableValue value={change.newValue} tone={nextTone} />
                  </td>
                  <td className="px-6 py-4 text-right">
                    <SeverityPill severity={change.severity} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Tablet & Mobile stacked difference inspector (< 1024px) */}
      <div className="divide-y divide-[var(--rr-border)] lg:hidden">
        {changes.map((change, index) => {
          const meta = getChangeMeta(change);
          const prevTone =
            change.kind === "removed" || change.kind === "type_changed"
              ? "removed"
              : "neutral";
          const nextTone =
            change.kind === "added" || change.kind === "type_changed"
              ? "added"
              : "neutral";

          return (
            <article
              key={`${change.path}-${change.kind}-${index}`}
              className={`border-l-4 px-4 py-4 sm:px-5 ${meta.accentBorder}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1 rounded-[3px] border px-2 py-0.5 font-mono text-[12px] font-semibold ${meta.pillClass}`}
                  >
                    <span aria-hidden="true">{meta.glyph}</span>
                    <span>{meta.label}</span>
                  </span>
                  {change.message && (
                    <span className="text-[13px] font-medium text-[#4E5751]">
                      {change.message}
                    </span>
                  )}
                </div>
                <SeverityPill severity={change.severity} />
              </div>

              <code className="mt-2.5 inline-block max-w-full break-all rounded-[4px] border border-[var(--rr-border)] bg-[var(--rr-signal-paper)] px-2 py-1 font-mono text-[13px] font-semibold leading-[1.45] text-[var(--rr-graphite)] sm:text-[14px]">
                {change.path}
              </code>

              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <span className="mb-1 block font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-[#4E5751]">
                    Previous
                  </span>
                  <InspectableValue
                    value={change.previousValue}
                    tone={prevTone}
                  />
                </div>
                <div>
                  <span className="mb-1 block font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-[#4E5751]">
                    New
                  </span>
                  <InspectableValue value={change.newValue} tone={nextTone} />
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
