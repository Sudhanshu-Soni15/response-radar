import { useState } from "react";
import { StatusBadge } from "../../../components/ui/StatusBadge";

export function EndpointResultRow({ result }) {
  const [open, setOpen] = useState(false);
  const changes = result.structuralChanges?.changes || [];
  const issues = result.validationResult?.issues || [];

  return (
    <>
      <tr
        className={`cursor-pointer border-t border-slate-100 hover:bg-slate-50/60 ${open ? "bg-slate-50" : ""}`}
        onClick={() => setOpen((v) => !v)}
      >
        <td className="px-4 py-3 text-xs">
          <span className="font-semibold text-slate-700">
            {result.contractName}
          </span>
          {result.endpointStatus === "archived" && (
            <span className="ml-1.5 rounded border border-slate-300 bg-slate-100 px-1 py-0.5 text-[9px] font-bold uppercase text-slate-600">
              Archived
            </span>
          )}
          <span className="mt-0.5 block font-mono text-[10px] text-slate-400">
            {result.contractId || "Unknown contract ID"}
          </span>
          <span className="ml-1 text-[10px] text-slate-400">
            {open ? "▾" : "▸"}
          </span>
        </td>
        <td className="px-4 py-3">
          <StatusBadge status={result.status} />
        </td>
        <td className="px-4 py-3 text-xs">
          {result.httpStatus ? (
            <span
              className={
                result.httpStatus >= 200 && result.httpStatus < 300
                  ? "font-bold text-emerald-600"
                  : "font-bold text-rose-600"
              }
            >
              {result.httpStatus}
            </span>
          ) : (
            <span className="text-slate-300">—</span>
          )}
          <span className="mt-1 block">
            <StatusBadge status={result.requestStatus || "skipped"} />
          </span>
        </td>
        <td className="px-4 py-3 text-xs text-slate-500">
          {result.responseTimeMs != null ? `${result.responseTimeMs} ms` : "—"}
        </td>
        <td className="px-4 py-3">
          <StatusBadge status={result.validationStatus} />
        </td>
        <td className="px-4 py-3">
          <StatusBadge status={result.structuralStatus} />
        </td>
      </tr>
      {open && (
        <tr className="border-t border-slate-100 bg-slate-50">
          <td colSpan={6} className="px-5 py-4">
            <div className="space-y-4 text-xs">
              <div className="grid gap-2 sm:grid-cols-3">
                <div className="rounded-lg border border-slate-200 bg-white p-3">
                  <dt className="text-[10px] font-bold text-slate-400">URL</dt>
                  <dd className="mt-1 truncate font-mono text-slate-600">
                    {result.url || "Unavailable"}
                  </dd>
                  <dd className="mt-1 truncate text-[10px] text-slate-400">
                    {result.contractName} ·{" "}
                    {result.contractId || "Unknown contract ID"}
                  </dd>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white p-3">
                  <dt className="text-[10px] font-bold text-slate-400">
                    Content-Type
                  </dt>
                  <dd className="mt-1 text-slate-600">
                    {result.contentType || "—"}
                  </dd>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white p-3">
                  <dt className="text-[10px] font-bold text-slate-400">
                    Checks available
                  </dt>
                  <dd className="mt-1 space-y-0.5">
                    <span
                      className={`block ${result.hasBaseline ? "text-teal-700" : "text-slate-400"}`}
                    >
                      {result.hasBaseline ? "✓" : "—"} Baseline
                    </span>
                    <span
                      className={`block ${result.hasValidationRules ? "text-teal-700" : "text-slate-400"}`}
                    >
                      {result.hasValidationRules ? "✓" : "—"} Validation rules
                    </span>
                  </dd>
                </div>
              </div>

              {result.skipReason && (
                <div className="rounded-lg border border-slate-300 bg-slate-100 px-3 py-2 text-slate-700">
                  <strong className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
                    Endpoint skipped
                  </strong>
                  {result.skipReason}
                </div>
              )}

              {result.structuralSkipReason && !result.skipReason && (
                <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-600">
                  <strong className="mr-1 text-[10px] font-bold uppercase text-slate-400">
                    Structural comparison skipped:
                  </strong>
                  {result.structuralSkipReason}
                </div>
              )}

              {result.requestError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700">
                  <strong className="mb-1 block text-[10px] font-bold uppercase text-rose-500">
                    Endpoint error
                  </strong>
                  {result.requestError}
                </div>
              )}

              {result.structuralChanges && changes.length > 0 && (
                <div>
                  <h4 className="mb-2 text-[10px] font-bold uppercase text-slate-500">
                    Structural changes ({changes.length})
                  </h4>
                  <div className="overflow-x-auto rounded-lg border border-slate-200">
                    <table className="w-full min-w-[480px] text-[11px]">
                      <thead className="bg-slate-100 text-[10px] text-slate-400">
                        <tr>
                          <th className="px-3 py-2 text-left">PATH</th>
                          <th className="px-3 py-2 text-left">KIND</th>
                          <th className="px-3 py-2 text-left">SEVERITY</th>
                        </tr>
                      </thead>
                      <tbody>
                        {changes.map((c, i) => (
                          <tr key={i} className="border-t border-slate-100">
                            <td className="px-3 py-2">
                              <code className="rounded bg-teal-50 px-1 text-teal-700">
                                {c.path}
                              </code>
                            </td>
                            <td className="px-3 py-2 text-slate-500">
                              {c.message}
                            </td>
                            <td className="px-3 py-2">
                              <span
                                className={
                                  c.severity === "breaking"
                                    ? "font-bold text-rose-600"
                                    : "text-emerald-600"
                                }
                              >
                                {c.severity}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
              {result.structuralChanges && changes.length === 0 && (
                <p className="text-emerald-700">
                  ✓ No structural changes detected.
                </p>
              )}

              {issues.length > 0 && (
                <div>
                  <h4 className="mb-2 text-[10px] font-bold uppercase text-slate-500">
                    Validation issues ({issues.length})
                  </h4>
                  <div className="space-y-1">
                    {issues.map((issue, i) => (
                      <div
                        key={i}
                        className={`rounded border px-3 py-2 ${issue.severity === "error" ? "border-rose-200 bg-rose-50 text-rose-700" : "border-amber-200 bg-amber-50 text-amber-700"}`}
                      >
                        <span className="font-bold">[{issue.rule}]</span>{" "}
                        <code>{issue.path}</code>: {issue.explanation}
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {result.hasValidationRules &&
                issues.length === 0 &&
                result.validationStatus === "passed" && (
                  <p className="text-emerald-700">
                    ✓ All validation rules passed.
                  </p>
                )}

              {!result.hasBaseline &&
                !result.hasValidationRules &&
                !result.requestError && (
                  <p className="text-slate-400">
                    No baseline or validation rules configured for this
                    endpoint. Only the HTTP request was executed. To enable
                    structural comparison or validation, save a baseline and
                    configure rules on the Live API page.
                  </p>
                )}
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
