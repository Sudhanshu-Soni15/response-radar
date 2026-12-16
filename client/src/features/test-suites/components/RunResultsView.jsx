import { Button } from "../../../components/ui/Button";
import { Card } from "../../../components/ui/Card";
import { EmptyState } from "../../../components/ui/EmptyState";
import { StatusBadge } from "../../../components/ui/StatusBadge";
import { EndpointResultRow } from "./EndpointResultRow";

export function RunResultsView({ run, onClose }) {
  if (!run) return null;
  const results = run.results || [];
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-bold text-[#1c3951]">
            Run results — {run.suiteName}
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Completed in {run.durationMs} ms · {run.summary?.total} endpoint
            {run.summary?.total !== 1 ? "s" : ""} ·{" "}
            {new Date(run.createdAt).toLocaleString()}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge status={run.status} />
          <Button onClick={onClose}>← Back to suites</Button>
        </div>
      </div>

      <div className="mb-6 grid grid-cols-2 gap-4 sm:grid-cols-5">
        {[
          {
            label: "Total",
            value: run.summary?.total ?? 0,
            color: "text-slate-700",
          },
          {
            label: "Passed",
            value: run.summary?.passed ?? 0,
            color: "text-emerald-600",
          },
          {
            label: "Failed",
            value: run.summary?.failed ?? 0,
            color: "text-rose-600",
          },
          {
            label: "Warning",
            value: run.summary?.warning ?? 0,
            color: "text-amber-600",
          },
          {
            label: "Skipped",
            value: run.summary?.skipped ?? 0,
            color: "text-slate-400",
          },
        ].map(({ label, value, color }) => (
          <Card key={label} className="p-4 text-center">
            <span className="text-[10px] font-bold text-slate-500">
              {label}
            </span>
            <strong className={`mt-1 block text-2xl ${color}`}>{value}</strong>
          </Card>
        ))}
      </div>

      <Card className="mb-5 p-4">
        <p className="text-[11px] text-slate-500">
          <strong className="text-slate-600">Status precedence: </strong>
          <span className="font-semibold text-rose-600">failed</span> &gt;{" "}
          <span className="font-semibold text-amber-600">warning</span> &gt;{" "}
          <span className="font-semibold text-emerald-600">passed</span> &gt;{" "}
          <span className="font-semibold text-slate-400">skipped</span>. An HTTP
          200 alone does not make an endpoint pass — structural and validation
          checks must also pass when configured. Endpoints with no usable checks
          are marked <em>skipped</em>, even when the HTTP request succeeds.
        </p>
      </Card>

      <Card className="overflow-hidden">
        <div className="border-b border-slate-100 px-5 py-4">
          <h3 className="font-bold text-[#1c3951]">Endpoint results</h3>
          <p className="mt-0.5 text-xs text-slate-400">
            Click any row to expand details, structural changes, and validation
            issues.
          </p>
        </div>
        {results.length === 0 ? (
          <EmptyState
            title="No endpoints in this run"
            text="Add contracts to the suite and run it again."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] text-left">
              <thead className="bg-slate-50 text-[10px] text-slate-400">
                <tr>
                  <th className="px-4 py-3">ENDPOINT</th>
                  <th className="px-4 py-3">RESULT</th>
                  <th className="px-4 py-3">HTTP</th>
                  <th className="px-4 py-3">TIME</th>
                  <th className="px-4 py-3">VALIDATION</th>
                  <th className="px-4 py-3">SCHEMA</th>
                </tr>
              </thead>
              <tbody>
                {results.map((r, i) => (
                  <EndpointResultRow key={i} result={r} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
