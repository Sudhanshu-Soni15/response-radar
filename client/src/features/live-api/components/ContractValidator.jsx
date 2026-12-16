import { Card } from "../../../components/ui/Card";
import { EmptyState } from "../../../components/ui/EmptyState";

const SEVERITY_STYLES = {
  error: "bg-rose-100 text-rose-700",
  warning: "bg-amber-100 text-amber-700",
};
const TYPE_OPTIONS = [
  "string",
  "number",
  "boolean",
  "object",
  "array",
  "null",
  "any",
];
const ADDITIONAL_OPTIONS = ["allow", "warn", "error"];

export function ContractValidator({
  localRules,
  updateRule,
  setLocalRules,
  validationResult,
  validationError,
  validating,
  rulesSaved,
  savingRules,
  hasContract,
  database,
  onGenerate,
  onValidate,
  onSaveRules,
  onClearResult,
}) {
  const canSave =
    hasContract &&
    database === "Database Connected" &&
    localRules &&
    !rulesSaved;

  return (
    <div className="space-y-5">
      {/* Action bar */}
      <Card className="p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-bold text-[#1c3951]">Validation rules</h3>
            <p className="mt-1 text-[11px] text-slate-500">
              Generate a draft from the current response, then adjust rules
              before validating. A single sample cannot determine every
              field&apos;s true optionality — review carefully.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={onGenerate}
              className="rounded-lg border border-sky-300 bg-sky-50 px-3 py-2 text-xs font-bold text-sky-700 transition hover:bg-sky-100"
            >
              ⚡ Generate from response
            </button>
            {localRules && (
              <>
                <button
                  onClick={onValidate}
                  disabled={validating}
                  className="rounded-lg bg-gradient-to-r from-teal-600 to-sky-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:shadow-md disabled:opacity-60"
                >
                  {validating ? "Validating…" : "Validate Response →"}
                </button>
                {canSave && (
                  <button
                    onClick={onSaveRules}
                    disabled={savingRules}
                    className="rounded-lg border border-teal-500 bg-teal-50 px-3 py-2 text-xs font-bold text-teal-700 transition hover:bg-teal-100 disabled:opacity-50"
                  >
                    {savingRules ? "Saving…" : "Save rules to contract"}
                  </button>
                )}
                {rulesSaved && (
                  <span className="flex items-center rounded-lg bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-700">
                    ✓ Rules saved
                  </span>
                )}
                {!hasContract && localRules && (
                  <span className="flex items-center rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700">
                    Save baseline first to persist rules
                  </span>
                )}
              </>
            )}
          </div>
        </div>
        {validationError && (
          <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
            {validationError}
          </div>
        )}
      </Card>

      {/* Rule editor */}
      {localRules ? (
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <span className="text-[10px] font-extrabold tracking-[.16em] text-slate-500">
              FIELD RULES ({localRules.length})
            </span>
            <button
              onClick={() => {
                setLocalRules(null);
                onClearResult();
              }}
              className="text-[10px] text-slate-400 hover:text-rose-600"
            >
              Clear rules
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-xs">
              <thead className="bg-slate-50 text-[10px] text-slate-400">
                <tr>
                  <th className="px-4 py-3">FIELD PATH</th>
                  <th className="px-4 py-3">TYPE</th>
                  <th className="px-4 py-3">REQUIRED</th>
                  <th className="px-4 py-3">ALLOWED VALUES</th>
                  <th className="px-4 py-3">EXTRA FIELDS</th>
                </tr>
              </thead>
              <tbody>
                {localRules.map((rule, i) => (
                  <tr
                    key={`${rule.path}-${i}`}
                    className="border-t border-slate-100 hover:bg-slate-50/60"
                  >
                    <td className="px-4 py-3">
                      <code className="rounded bg-teal-50 px-1.5 py-1 text-[11px] text-teal-700">
                        {rule.path || "(root)"}
                      </code>
                    </td>
                    <td className="px-4 py-3">
                      <select
                        value={rule.type || "any"}
                        onChange={(e) => updateRule(i, "type", e.target.value)}
                        className="rounded border border-slate-200 bg-white px-2 py-1 text-xs outline-none focus:border-teal-400"
                      >
                        {TYPE_OPTIONS.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3">
                      <label className="flex cursor-pointer items-center gap-2">
                        <input
                          type="checkbox"
                          checked={!!rule.required}
                          onChange={(e) =>
                            updateRule(i, "required", e.target.checked)
                          }
                          className="accent-teal-600"
                        />
                        <span
                          className={
                            rule.required
                              ? "font-bold text-teal-700"
                              : "text-slate-400"
                          }
                        >
                          {rule.required ? "Required" : "Optional"}
                        </span>
                      </label>
                    </td>
                    <td className="px-4 py-3">
                      <input
                        type="text"
                        placeholder='e.g. "active","inactive"'
                        value={
                          Array.isArray(rule.allowedValues)
                            ? rule.allowedValues
                                .map((v) => JSON.stringify(v))
                                .join(", ")
                            : ""
                        }
                        onChange={(e) => {
                          const raw = e.target.value.trim();
                          if (!raw) {
                            updateRule(i, "allowedValues", null);
                            return;
                          }
                          try {
                            const parsed = JSON.parse(`[${raw}]`);
                            updateRule(i, "allowedValues", parsed);
                          } catch {
                            /* keep as-is while user is typing */
                          }
                        }}
                        className="w-full rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[11px] outline-none focus:border-teal-400"
                      />
                    </td>
                    <td className="px-4 py-3">
                      {rule.type === "object" ? (
                        <select
                          value={rule.additionalFields || "allow"}
                          onChange={(e) =>
                            updateRule(i, "additionalFields", e.target.value)
                          }
                          className="rounded border border-slate-200 bg-white px-2 py-1 text-xs outline-none focus:border-teal-400"
                        >
                          {ADDITIONAL_OPTIONS.map((o) => (
                            <option key={o} value={o}>
                              {o}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : (
        <Card>
          <EmptyState
            title="No rules configured"
            text={
              "Click \u201cGenerate from response\u201d to create a draft schema, or load a saved contract that already has validation rules."
            }
          />
        </Card>
      )}

      {/* Validation result */}
      {validationResult && (
        <>
          <div className="mt-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-[#1c3951]">Validation result</h3>
                <p className="mt-1 text-xs text-slate-500">
                  {validationResult.passed
                    ? "✓ All rules passed — the response conforms to the contract."
                    : `✗ ${validationResult.summary.failed} rule${validationResult.summary.failed !== 1 ? "s" : ""} failed.`}
                  {validationResult.summary.warnings > 0 &&
                    ` · ${validationResult.summary.warnings} warning${validationResult.summary.warnings !== 1 ? "s" : ""}.`}
                </p>
              </div>
              <button
                onClick={onClearResult}
                className="text-xs text-slate-400 hover:text-slate-600"
              >
                Dismiss
              </button>
            </div>

            {/* Summary badges */}
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              {[
                {
                  label: "Rules checked",
                  value: validationResult.summary.total,
                  color: "text-slate-700",
                },
                {
                  label: "Passed",
                  value: validationResult.summary.passed,
                  color: "text-emerald-600",
                },
                {
                  label: "Failed",
                  value: validationResult.summary.failed,
                  color: "text-rose-600",
                },
                {
                  label: "Warnings",
                  value: validationResult.summary.warnings,
                  color: "text-amber-600",
                },
              ].map(({ label, value, color }) => (
                <Card key={label} className="p-4 text-center">
                  <span className="text-[10px] font-bold text-slate-500">
                    {label}
                  </span>
                  <strong className={`mt-1 block text-2xl ${color}`}>
                    {value}
                  </strong>
                </Card>
              ))}
            </div>

            {/* Overall badge */}
            <div
              className={`mt-4 flex items-center gap-3 rounded-xl border px-5 py-4 ${validationResult.passed ? "border-emerald-200 bg-emerald-50" : "border-rose-200 bg-rose-50"}`}
            >
              <span
                className={`text-2xl ${validationResult.passed ? "text-emerald-600" : "text-rose-600"}`}
              >
                {validationResult.passed ? "✓" : "✗"}
              </span>
              <div>
                <strong
                  className={`block text-sm ${validationResult.passed ? "text-emerald-800" : "text-rose-800"}`}
                >
                  Contract {validationResult.passed ? "PASSED" : "FAILED"}
                </strong>
                <span className="text-xs text-slate-500">
                  {validationResult.passed
                    ? "The response satisfies all configured validation rules."
                    : `${validationResult.summary.failed} error${validationResult.summary.failed !== 1 ? "s" : ""} must be resolved.`}
                </span>
              </div>
            </div>
          </div>

          {/* Issues table */}
          {validationResult.issues.length > 0 && (
            <Card className="mt-5 overflow-hidden">
              <div className="border-b border-slate-100 px-5 py-4">
                <h3 className="font-bold text-[#1c3951]">Validation issues</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-left text-xs">
                  <thead className="bg-slate-50 text-[10px] text-slate-400">
                    <tr>
                      <th className="px-5 py-3">SEVERITY</th>
                      <th className="px-5 py-3">PATH</th>
                      <th className="px-5 py-3">EXPECTED</th>
                      <th className="px-5 py-3">ACTUAL</th>
                      <th className="px-5 py-3">EXPLANATION</th>
                    </tr>
                  </thead>
                  <tbody>
                    {validationResult.issues.map((issue, i) => (
                      <tr
                        key={`${issue.path}-${issue.rule}-${i}`}
                        className="border-t border-slate-100"
                      >
                        <td className="px-5 py-3">
                          <span
                            className={`rounded px-2 py-1 text-[10px] font-bold uppercase ${SEVERITY_STYLES[issue.severity] || "bg-slate-100 text-slate-600"}`}
                          >
                            {issue.severity}
                          </span>
                        </td>
                        <td className="px-5 py-3">
                          <code className="rounded bg-teal-50 px-1.5 py-1 text-teal-700">
                            {issue.path}
                          </code>
                        </td>
                        <td className="max-w-40 truncate px-5 py-3 text-slate-500">
                          {issue.expected}
                        </td>
                        <td className="max-w-40 truncate px-5 py-3 text-slate-500">
                          {issue.actual}
                        </td>
                        <td className="px-5 py-3 text-slate-600">
                          {issue.explanation}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          {validationResult.issues.length === 0 && (
            <Card className="mt-5">
              <EmptyState
                title="No issues found"
                text="The response satisfies all configured validation rules."
              />
            </Card>
          )}
        </>
      )}
    </div>
  );
}
