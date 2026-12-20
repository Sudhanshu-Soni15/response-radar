import { useState } from "react";
import { formatByteSize } from "../../../utils/formatters";
import {
  classifyResponseBody,
  isHttp2xx,
  resolveResponseDisplay,
} from "../responseClassification";

function getHttpStatusStyle(status) {
  if (isHttp2xx(status)) {
    return {
      label: "2xx",
      pill: "border-[#96B332] bg-[#EEF5D3] text-[#2B3D05]",
      dot: "rounded-full bg-[#3D520A]",
      isError: false,
    };
  }
  if (status >= 300 && status < 400) {
    return {
      label: "non-2xx (3xx)",
      pill: "border-[#D97706]/50 bg-[#FEF3C7] text-[#78350F]",
      dot: "rounded-[2px] bg-[#D97706]",
      isError: false,
    };
  }
  return {
    label: "non-2xx",
    pill: "border-[#B84531]/45 bg-[#F2765B]/15 text-[#8F2916]",
    dot: "rotate-45 bg-[#B84531]",
    isError: true,
  };
}

function getBodyTabLabel(bodyKind) {
  switch (bodyKind) {
    case "structured-json":
      return "Body (JSON)";
    case "json-primitive":
      return "Body (JSON primitive)";
    case "malformed-json":
      return "Body (Malformed JSON)";
    case "empty":
      return "Body (Empty)";
    default:
      return "Body (Text)";
  }
}

export function ResponseViewer({
  resp,
  jsonCollapsed,
  onToggleCollapse,
  copied,
  onCopy,
  headersOpen,
  onSelectTab,
}) {
  const [viewState, setViewState] = useState(null);
  if (!resp) return null;

  const classification = resp.bodyKind
    ? resp
    : classifyResponseBody(resp.body, resp.contentType);
  const { bodyKind, contentTypeMismatch, parseError } = classification;
  const isStructuredJson = Boolean(classification.isStructuredJson);
  const respKey = resp.responseId ?? resp.url ?? null;
  const activeViewMode =
    isStructuredJson && respKey !== null && viewState?.respKey === respKey
      ? viewState.mode
      : "pretty";
  const display = resolveResponseDisplay({
    classification: {
      ...classification,
      rawBody:
        typeof classification.rawBody === "string"
          ? classification.rawBody
          : resp.body,
    },
    viewMode: activeViewMode,
  });
  const statusMeta = getHttpStatusStyle(resp.status);
  const headerEntries = Object.entries(resp.headers || {});
  const contentTypeShort = (resp.contentType || "unknown").split(";")[0];
  const bodyText = display.text;

  return (
    <section
      aria-label="Live HTTP response inspector"
      className="min-w-0 overflow-hidden rounded-[6px] border border-[#2D3936] bg-[#17211F]"
    >
      {/* Response Metadata Strip */}
      <div className="border-b border-[#34423E] bg-[#242E2B] px-4 py-3.5 sm:px-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <span className="block font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[#9BA49E]">
              Response Metadata
            </span>
            <p className="mt-1 break-all font-mono text-[13px] text-[#F0EFE7]">
              {resp.endpointName ? (
                <span className="font-semibold text-[var(--rr-radar-lime)]">
                  {resp.endpointName}
                  {" · "}
                </span>
              ) : null}
              <span>{resp.url}</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 font-mono text-[12px] tabular-nums">
            <span
              className={`inline-flex items-center gap-1.5 rounded-[3px] border px-2.5 py-1 font-semibold ${statusMeta.pill}`}
            >
              <span
                aria-hidden="true"
                className={`inline-block size-1.5 shrink-0 ${statusMeta.dot}`}
              />
              <span>
                HTTP {resp.status}
                {resp.statusText ? ` ${resp.statusText}` : ""} · {statusMeta.label}
              </span>
            </span>

            {resp.elapsed != null && (
              <span className="rounded-[3px] border border-[#3B4A45] bg-[#17211F] px-2.5 py-1 text-[#F0EFE7]">
                {resp.elapsed} ms
              </span>
            )}
            {resp.size != null && (
              <span className="rounded-[3px] border border-[#3B4A45] bg-[#17211F] px-2.5 py-1 text-[#F0EFE7]">
                {formatByteSize(resp.size)}
              </span>
            )}
            <span className="rounded-[3px] border border-[#3B4A45] bg-[#17211F] px-2.5 py-1 text-[#B8C0BA]">
              {contentTypeShort}
            </span>
          </div>
        </div>
      </div>

      {/* Distinct HTTP error vs non-JSON notices */}
      {statusMeta.isError && (
        <div
          role="status"
          className="border-b border-[#F2765B]/40 bg-[#2C1814] px-4 py-2.5 font-mono text-[12px] leading-[1.45] text-[#FFD7CE] sm:px-5"
        >
          Target server returned HTTP {resp.status}
          {resp.statusText ? ` (${resp.statusText})` : ""}. The proxy request
          completed cleanly; inspect the error payload below.
        </div>
      )}

      {bodyKind === "empty" && (
        <div
          role="status"
          className="border-b border-[#34423E] bg-[#1E2825] px-4 py-2.5 font-mono text-[12px] leading-[1.45] text-[#DCE2DD] sm:px-5"
        >
          Empty response body — nothing to save as a baseline, compare, or
          validate.
        </div>
      )}

      {bodyKind === "json-primitive" && (
        <div
          role="status"
          className="border-b border-[#D97706]/40 bg-[#2A2213] px-4 py-2.5 font-mono text-[12px] leading-[1.45] text-[#FDE68A] sm:px-5"
        >
          Valid JSON primitive — baseline saving, structural comparison, and
          contract validation require a JSON object or array.
          {contentTypeMismatch ? ` (Content-Type: ${contentTypeShort})` : ""}
        </div>
      )}

      {bodyKind === "malformed-json" && (
        <div
          role="status"
          className="border-b border-[#F2765B]/40 bg-[#2C1814] px-4 py-2.5 font-mono text-[12px] leading-[1.45] text-[#FFD7CE] sm:px-5"
        >
          Malformed JSON ({contentTypeShort}) — body could not be parsed as
          valid JSON{parseError ? `: ${parseError}` : "."} Baseline saving,
          comparison, and validation are disabled.
        </div>
      )}

      {bodyKind === "non-json" && (
        <div
          role="status"
          className="border-b border-[#34423E] bg-[#1E2825] px-4 py-2.5 font-mono text-[12px] leading-[1.45] text-[#DCE2DD] sm:px-5"
        >
          Non-JSON content ({contentTypeShort}) — displayed as raw text.
          Structural comparison and JSON contract validation require a JSON
          object or array.
        </div>
      )}

      {bodyKind === "structured-json" && contentTypeMismatch && (
        <div
          role="status"
          className="border-b border-[#D97706]/40 bg-[#2A2213] px-4 py-2.5 font-mono text-[12px] leading-[1.45] text-[#FDE68A] sm:px-5"
        >
          Valid JSON object/array detected, though Content-Type is{" "}
          {contentTypeShort}.
        </div>
      )}

      {/* Body / Headers Tab Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#34423E] bg-[#1E2825] px-4 py-2 sm:px-5">
        <div role="tablist" aria-label="Response views" className="flex gap-1">
          <button
            type="button"
            role="tab"
            aria-selected={!headersOpen}
            onClick={() => onSelectTab(false)}
            className={`rounded-[4px] px-3 py-1.5 font-mono text-[12px] font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--rr-radar-lime)] ${
              !headersOpen
                ? "border border-[var(--rr-radar-lime)]/50 bg-[#17211F] text-[var(--rr-radar-lime)]"
                : "border border-transparent text-[#B8C0BA] hover:bg-[#242E2B] hover:text-[#FAF9F3]"
            }`}
          >
            {getBodyTabLabel(bodyKind)}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={headersOpen}
            onClick={() => onSelectTab(true)}
            className={`rounded-[4px] px-3 py-1.5 font-mono text-[12px] font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--rr-radar-lime)] ${
              headersOpen
                ? "border border-[var(--rr-radar-lime)]/50 bg-[#17211F] text-[var(--rr-radar-lime)]"
                : "border border-transparent text-[#B8C0BA] hover:bg-[#242E2B] hover:text-[#FAF9F3]"
            }`}
          >
            Headers ({headerEntries.length})
          </button>
        </div>

        {!headersOpen && (
          <div className="flex items-center gap-2">
            {display.supportsToggle && (
              <div
                role="group"
                aria-label="JSON body format"
                className="inline-flex overflow-hidden rounded-[4px] border border-[#3B4A45] bg-[#17211F] font-mono text-[12px]"
              >
                <button
                  type="button"
                  aria-pressed={activeViewMode === "pretty"}
                  onClick={() => setViewState({ respKey, mode: "pretty" })}
                  className={`px-2.5 py-1 transition focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--rr-radar-lime)] ${
                    activeViewMode === "pretty"
                      ? "bg-[var(--rr-radar-lime)] font-semibold text-[var(--rr-graphite)]"
                      : "text-[#B8C0BA] hover:bg-[#242E2B] hover:text-[#FAF9F3]"
                  }`}
                >
                  Pretty
                </button>
                <button
                  type="button"
                  aria-pressed={activeViewMode === "raw"}
                  onClick={() => setViewState({ respKey, mode: "raw" })}
                  className={`border-l border-[#3B4A45] px-2.5 py-1 transition focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--rr-radar-lime)] ${
                    activeViewMode === "raw"
                      ? "bg-[var(--rr-radar-lime)] font-semibold text-[var(--rr-graphite)]"
                      : "text-[#B8C0BA] hover:bg-[#242E2B] hover:text-[#FAF9F3]"
                  }`}
                >
                  Raw
                </button>
              </div>
            )}
            {isStructuredJson && (
              <button
                type="button"
                onClick={onToggleCollapse}
                className="rounded-[4px] border border-[#3B4A45] bg-[#17211F] px-2.5 py-1 font-mono text-[12px] text-[#DCE2DD] transition hover:border-[#68716B] hover:text-[#FAF9F3] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--rr-radar-lime)]"
              >
                {jsonCollapsed ? "Expand" : "Collapse"}
              </button>
            )}
            <button
              type="button"
              onClick={onCopy}
              className={`rounded-[4px] border px-2.5 py-1 font-mono text-[12px] transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--rr-radar-lime)] ${
                copied
                  ? "border-[var(--rr-radar-lime)] bg-[var(--rr-radar-lime)] font-semibold text-[var(--rr-graphite)]"
                  : "border-[#3B4A45] bg-[#17211F] text-[#DCE2DD] hover:border-[#68716B] hover:text-[#FAF9F3]"
              }`}
            >
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
        )}
      </div>

      {/* Tab Panel */}
      {!headersOpen ? (
        <div role="tabpanel" aria-label="Response body">
          <pre
            className={`overflow-auto whitespace-pre bg-[#17211F] px-4 py-4 font-mono text-[13px] leading-[1.6] text-[#F0EFE7] sm:px-5 sm:text-[13.5px] ${
              jsonCollapsed ? "max-h-32" : "max-h-[440px]"
            }`}
          >
            {bodyText ? bodyText : "(Empty response body)"}
          </pre>
        </div>
      ) : (
        <div
          role="tabpanel"
          aria-label="Response headers"
          className="max-h-[440px] overflow-auto bg-[#17211F] p-4 sm:p-5"
        >
          {headerEntries.length === 0 ? (
            <p className="font-mono text-[13px] text-[#9BA49E]">
              No response headers returned.
            </p>
          ) : (
            <dl className="divide-y divide-[#242E2B] font-mono text-[12.5px] sm:text-[13px]">
              {headerEntries.map(([key, val]) => (
                <div
                  key={key}
                  className="grid grid-cols-1 gap-1 py-2 sm:grid-cols-[minmax(160px,220px)_1fr] sm:gap-4"
                >
                  <dt className="break-all font-semibold text-[var(--rr-radar-lime)]">
                    {key}
                  </dt>
                  <dd className="break-all text-[#DCE2DD]">{String(val)}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      )}
    </section>
  );
}
