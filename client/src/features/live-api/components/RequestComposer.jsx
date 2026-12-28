import { useId } from "react";
import { getEndpointId, hasApprovedBaseline } from "../../../utils/endpointRegistry";

export function RequestComposer({
  endpointName,
  onEndpointNameChange,
  url,
  onUrlChange,
  selectedEndpoint = null,
  urlMatches = [],
  onSelectEndpoint,
  loading,
  liveError,
  hasResponse,
  onSend,
}) {
  const nameId = useId();
  const urlId = useId();

  return (
    <section
      aria-label="GET request composer"
      className="rounded-[6px] border border-[#C8C9BE] bg-[var(--rr-surface)] p-4 sm:p-5"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[17px] font-semibold leading-[1.35] text-[var(--rr-graphite)] sm:text-[18px]">
          Request Composer
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          {selectedEndpoint && (
            <span className="rounded-[3px] border border-[#96B332] bg-[#EEF5D3] px-2.5 py-0.5 font-mono text-[11.5px] font-semibold text-[#2B3D05]">
              Selected: {selectedEndpoint.name} ({selectedEndpoint.endpointId || selectedEndpoint.id})
            </span>
          )}
          <span className="rounded-[3px] border border-[var(--rr-border)] bg-[var(--rr-signal-paper)] px-2.5 py-0.5 font-mono text-[12px] text-[#4E5751]">
            Proxied via backend SSRF guard
          </span>
        </div>
      </div>

      <div className="space-y-4">
        <div>
          <label
            htmlFor={urlId}
            className="mb-1.5 block font-mono text-[12px] font-semibold uppercase tracking-[0.06em] text-[#4E5751]"
          >
            API Endpoint URL
          </label>
          <div className="flex flex-col gap-3 lg:flex-row lg:items-stretch">
            <div className="flex min-h-[46px] min-w-0 flex-1 items-stretch overflow-hidden rounded-[4px] border border-[#BFC2B6] bg-[#FAF9F3] transition-colors focus-within:border-[var(--rr-graphite)] focus-within:ring-1 focus-within:ring-[var(--rr-graphite)]">
              <span
                aria-hidden="true"
                className="flex shrink-0 items-center border-r border-[#2D3936] bg-[var(--rr-graphite)] px-3.5 font-mono text-[13px] font-semibold tracking-[0.05em] text-[var(--rr-radar-lime)]"
              >
                GET
              </span>
              <input
                id={urlId}
                type="url"
                value={url}
                onChange={(e) => onUrlChange(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && !loading && onSend()}
                placeholder="https://api.example.com/endpoint"
                className="min-w-0 flex-1 bg-transparent px-3.5 py-2.5 font-mono text-[14px] text-[var(--rr-graphite)] placeholder-[#68716B] outline-none focus-visible:outline-none sm:text-[15px]"
              />
            </div>

            <button
              type="button"
              onClick={onSend}
              disabled={loading}
              className="inline-flex min-h-[46px] w-full shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-[4px] border border-[var(--rr-graphite)] bg-[var(--rr-graphite)] px-5 py-2.5 text-[14px] font-semibold text-[var(--rr-radar-lime)] transition hover:bg-[var(--rr-graphite-secondary)] disabled:cursor-not-allowed disabled:opacity-65 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--rr-graphite)] lg:w-auto"
            >
              {loading ? (
                <>
                  <span
                    aria-hidden="true"
                    className="inline-block size-2 animate-pulse rounded-full bg-[var(--rr-radar-lime)]"
                  />
                  <span>Sending…</span>
                </>
              ) : (
                <span>Send GET Request →</span>
              )}
            </button>
          </div>
        </div>

        <div>
          <label
            htmlFor={nameId}
            className="mb-1.5 block font-mono text-[12px] font-semibold uppercase tracking-[0.06em] text-[#4E5751]"
          >
            Endpoint Name{" "}
            <span className="font-sans font-normal normal-case tracking-normal text-[#4E5751]">
              (optional)
            </span>
          </label>
          <input
            id={nameId}
            type="text"
            value={endpointName}
            onChange={(e) => onEndpointNameChange(e.target.value)}
            placeholder="e.g. User Profile API"
            className="block min-h-[44px] w-full rounded-[4px] border border-[#BFC2B6] bg-[#FAF9F3] px-3.5 py-2 text-[14px] text-[var(--rr-graphite)] placeholder-[#68716B] outline-none transition focus:border-[var(--rr-graphite)] focus:ring-1 focus:ring-[var(--rr-graphite)] focus-visible:outline-none sm:text-[15px]"
          />
        </div>
      </div>

      {!selectedEndpoint && Array.isArray(urlMatches) && urlMatches.length > 0 && (
        <div
          role="status"
          className="mt-4 space-y-2.5 rounded-[4px] border border-[#D97706]/55 bg-[#FEF3C7] px-4 py-3 text-[13px] text-[#78350F]"
        >
          <p className="font-medium">
            {urlMatches.length === 1
              ? "An active registered endpoint matches this URL. Select it explicitly to attach its ID, baseline, and validation rules:"
              : `${urlMatches.length} active endpoints share this URL. Select the exact endpoint you want by name and ID:`}
          </p>
          <div className="flex flex-wrap gap-2">
            {urlMatches.map((match) => {
              const id = getEndpointId(match);
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onSelectEndpoint?.(match)}
                  className="inline-flex min-h-[34px] flex-col items-start rounded-[4px] border border-[var(--rr-graphite)] bg-[var(--rr-surface)] px-3 py-1.5 text-left text-[12px] text-[var(--rr-graphite)] transition hover:bg-[#EEF5D3]"
                >
                  <span className="font-semibold">
                    {match.name}{" "}
                    <span className="font-mono text-[11px] font-normal text-[#4E5751]">
                      · {hasApprovedBaseline(match) ? "Baseline approved" : "No baseline captured"}
                    </span>
                  </span>
                  <span className="font-mono text-[10.5px] text-[#68716B]">
                    ID: {id}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {liveError && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2.5 rounded-[4px] border border-[#B84531]/45 bg-[#F2765B]/15 px-4 py-3 text-[13px] leading-[1.5] text-[#8F2916] sm:text-[14px]"
        >
          <span
            aria-hidden="true"
            className="mt-1.5 inline-block size-2 shrink-0 rotate-45 bg-[#B84531]"
          />
          <div className="min-w-0">
            {!hasResponse && (
              <strong className="mr-1.5 font-mono text-[12px] uppercase tracking-[0.05em]">
                Request Error:
              </strong>
            )}
            <span>{liveError}</span>
          </div>
        </div>
      )}
    </section>
  );
}
