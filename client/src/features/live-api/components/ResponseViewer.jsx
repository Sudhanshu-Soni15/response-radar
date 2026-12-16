import { Button } from "../../../components/ui/Button";
import { Card } from "../../../components/ui/Card";
import { DiffTable } from "../../../components/ui/DiffTable";
import { EmptyState } from "../../../components/ui/EmptyState";
import { Stat } from "../../../components/ui/Stat";
import {
  formatByteSize,
  formatDate,
  normalizeUrl,
  statusCodeColor,
} from "../../../utils/formatters";

export function ResponseViewer({
  resp,
  jsonCollapsed,
  onToggleCollapse,
  copied,
  onCopy,
  headersOpen,
  onToggleHeaders,
  saving,
  sameSelectedUrl,
  onSaveBaseline,
  onFetchAgain,
  liveBaseline,
  onCompareBaseline,
  comparison,
}) {
  return (
    <>
      {resp && (
        <Card className="mt-6 overflow-hidden">
          <div className="border-b border-slate-100 px-5 py-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-bold text-[#1c3951]">Response</h2>
                {resp.url && (
                  <p className="mt-0.5 max-w-md truncate font-mono text-[11px] text-slate-400">
                    {resp.endpointName ? `${resp.endpointName} · ` : ""}
                    {resp.url}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-4 text-xs">
                <span className={`font-bold ${statusCodeColor(resp.status)}`}>
                  {resp.status} {resp.statusText}
                </span>
                <span className="text-slate-400">{resp.elapsed} ms</span>
                <span className="text-slate-400">
                  {formatByteSize(resp.size)}
                </span>
                <span className="rounded bg-slate-100 px-2 py-0.5 text-slate-500">
                  {(resp.contentType || "").split(";")[0]}
                </span>
              </div>
            </div>
          </div>
          <div className="border-b border-slate-100 px-5 py-4">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[10px] font-extrabold tracking-[.16em] text-slate-500">
                RESPONSE BODY
              </span>
              <div className="flex gap-2">
                {resp.isJson && (
                  <button
                    onClick={onToggleCollapse}
                    className="rounded border border-slate-200 px-2 py-1 text-[10px] text-slate-500 transition hover:bg-slate-50"
                  >
                    {jsonCollapsed ? "Expand" : "Collapse"}
                  </button>
                )}
                <button
                  onClick={onCopy}
                  className="rounded border border-slate-200 px-2 py-1 text-[10px] text-slate-500 transition hover:bg-slate-50"
                >
                  {copied ? "Copied ✓" : "Copy"}
                </button>
              </div>
            </div>
            <pre
              className={`overflow-auto rounded-lg bg-slate-50 p-4 font-mono text-xs leading-6 text-slate-700 transition-all ${jsonCollapsed ? "max-h-24" : "max-h-96"}`}
            >
              {resp.isJson ? JSON.stringify(resp.parsed, null, 2) : resp.body}
            </pre>
          </div>
          <div className="px-5 py-4">
            <button
              onClick={onToggleHeaders}
              className="flex items-center gap-2 text-[10px] font-extrabold tracking-[.16em] text-slate-500 transition hover:text-slate-700"
            >
              <span>{headersOpen ? "▾" : "▸"}</span>RESPONSE HEADERS (
              {Object.keys(resp.headers).length})
            </button>
            {headersOpen && (
              <div className="mt-3 rounded-lg bg-slate-50 p-3 font-mono text-xs">
                {Object.entries(resp.headers).map(([k, v]) => (
                  <div key={k} className="flex gap-3 py-1">
                    <span className="shrink-0 font-bold text-teal-700">
                      {k}
                    </span>
                    <span className="truncate text-slate-500">{String(v)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>
      )}

      {resp && (
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button
            onClick={onSaveBaseline}
            disabled={saving || !resp.isJson}
            className="rounded-lg border border-teal-500 bg-teal-50 px-4 py-2.5 text-xs font-bold text-teal-700 transition hover:bg-teal-100 disabled:opacity-40"
          >
            {saving
              ? "Saving…"
              : sameSelectedUrl
                ? "Update Baseline"
                : "Save as Baseline"}
          </button>
          <Button onClick={onFetchAgain}>Fetch Again</Button>
          {liveBaseline &&
            resp.isJson &&
            liveBaseline.isJson &&
            (sameSelectedUrl ? (
              <button
                onClick={onCompareBaseline}
                className="rounded-lg bg-gradient-to-r from-teal-600 to-sky-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:shadow-md"
              >
                Compare with Baseline →
              </button>
            ) : (
              <span className="flex items-center rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700">
                Selected baseline is for a different URL ({liveBaseline.url}).
                Comparison requires matching endpoints.
              </span>
            ))}
          {!resp.isJson && (
            <span className="flex items-center rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700">
              Non-JSON response — structural comparison is not available.
            </span>
          )}
        </div>
      )}

      {liveBaseline && (
        <Card className="mt-6 p-4 sm:p-5">
          <h3 className="mb-2 text-[10px] font-extrabold tracking-[.16em] text-slate-500">
            BASELINE STATUS
          </h3>
          <p className="text-sm text-slate-700">
            Baseline saved for{" "}
            <strong className="text-teal-700">
              &quot;{liveBaseline.name}&quot;
            </strong>
            <span className="ml-2 text-xs text-slate-400">
              · {liveBaseline.storage}
            </span>
          </p>
          <p className="mt-1 text-xs text-slate-400">
            HTTP {liveBaseline.status} · Saved{" "}
            {formatDate(liveBaseline.savedAt)}
          </p>
          {resp?.url &&
            normalizeUrl(liveBaseline.url) !== normalizeUrl(resp.url) && (
              <p className="mt-2 text-xs font-medium text-amber-700">
                Selected baseline is for{" "}
                <span className="font-mono">{liveBaseline.url}</span>, which
                differs from the current response URL (
                <span className="font-mono">{resp.url}</span>).
              </p>
            )}
        </Card>
      )}

      {comparison && (
        <>
          <div className="mb-4 mt-8">
            <h2 className="font-bold text-[#1c3951]">Comparison results</h2>
            <p className="mt-1 text-xs text-slate-500">
              {comparison.changes.length} structural change
              {comparison.changes.length !== 1 ? "s" : ""} detected between
              baseline and latest response.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <Stat
              label="Breaking changes"
              value={comparison.summary.breaking}
            />
            <Stat label="Fields added" value={comparison.summary.added} />
            <Stat
              label="Structure status"
              value={comparison.summary.unchanged ? "Stable" : "Changed"}
            />
          </div>
          <Card className="mt-6 overflow-hidden">
            <div className="border-b border-slate-100 px-5 py-5">
              <h2 className="font-bold text-[#1c3951]">Detailed differences</h2>
            </div>
            {comparison.changes.length === 0 ? (
              <EmptyState
                title="No structural changes detected"
                text="The response structure matches the baseline exactly."
              />
            ) : (
              <DiffTable changes={comparison.changes} />
            )}
          </Card>
        </>
      )}
    </>
  );
}
