import { useState } from "react";
import { isHttp2xx } from "../responseClassification";
import { getValidationMessage, getValidationOutcome } from "../validationOutcome";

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

function formatAllowedValues(values) {
  return Array.isArray(values)
    ? values.map((v) => JSON.stringify(v)).join(", ")
    : "";
}

function AllowedValuesInput({ allowedValues, onCommit, pathLabel }) {
  const serialized = formatAllowedValues(allowedValues);
  const [draft, setDraft] = useState(serialized);
  const [lastSynced, setLastSynced] = useState(serialized);
  const [syntaxInvalid, setSyntaxInvalid] = useState(false);

  if (serialized !== lastSynced) {
    setLastSynced(serialized);
    let draftMatchesProp = false;
    const trimmedDraft = draft.trim();
    if (!trimmedDraft && !serialized) {
      draftMatchesProp = true;
    } else if (trimmedDraft) {
      try {
        draftMatchesProp =
          JSON.stringify(JSON.parse(`[${trimmedDraft}]`)) ===
          JSON.stringify(allowedValues ?? null);
      } catch {
        draftMatchesProp = false;
      }
    }
    if (!draftMatchesProp) {
      setDraft(serialized);
      setSyntaxInvalid(false);
    }
  }

  const handleChange = (event) => {
    const next = event.target.value;
    setDraft(next);
    const trimmed = next.trim();
    if (!trimmed) {
      setSyntaxInvalid(false);
      onCommit(null);
      return;
    }
    try {
      const parsed = JSON.parse(`[${trimmed}]`);
      setSyntaxInvalid(false);
      onCommit(parsed);
    } catch {
      setSyntaxInvalid(true);
    }
  };

  return (
    <div className="min-w-0">
      <input
        type="text"
        aria-label={`Allowed values for ${pathLabel}`}
        placeholder='e.g. "active", "inactive"'
        value={draft}
        onChange={handleChange}
        aria-invalid={syntaxInvalid}
        className={`min-h-[34px] w-full rounded-[4px] border bg-[#FAF9F3] px-2.5 py-1 font-mono text-[12px] text-[var(--rr-graphite)] outline-none transition focus:ring-1 ${
          syntaxInvalid
            ? "border-[#B84531] focus:border-[#B84531] focus:ring-[#B84531]"
            : "border-[#BFC2B6] focus:border-[var(--rr-graphite)] focus:ring-[var(--rr-graphite)]"
        }`}
      />
      {syntaxInvalid && (
        <span className="mt-1 block font-mono text-[11px] text-[#8F2916]">
          Separate JSON values with commas
        </span>
      )}
    </div>
  );
}

function PolicyControl({ rule, onUpdate }) {
  if (rule.type === "object") {
    return (
      <select
        aria-label={`Extra fields policy for ${rule.path || "root"}`}
        value={rule.additionalFields || "allow"}
        onChange={(e) => onUpdate("additionalFields", e.target.value)}
        className="min-h-[34px] rounded-[4px] border border-[#BFC2B6] bg-[#FAF9F3] px-2.5 py-1 font-mono text-[12px] text-[var(--rr-graphite)] outline-none focus:border-[var(--rr-graphite)]"
      >
        {ADDITIONAL_OPTIONS.map((o) => (
          <option key={o} value={o}>
            extra: {o}
          </option>
        ))}
      </select>
    );
  }
  if (rule.type === "array") {
    return (
      <select
        aria-label={`Array item type for ${rule.path || "response"}`}
        value={rule.items?.type || ""}
        onChange={(e) =>
          onUpdate(
            "items",
            e.target.value ? { type: e.target.value } : null,
          )
        }
        className="min-h-[34px] rounded-[4px] border border-[#BFC2B6] bg-[#FAF9F3] px-2.5 py-1 font-mono text-[12px] text-[var(--rr-graphite)] outline-none focus:border-[var(--rr-graphite)]"
      >
        <option value="">items: any</option>
        {TYPE_OPTIONS.map((t) => (
          <option key={t} value={t}>
            items: {t}
          </option>
        ))}
      </select>
    );
  }
  return <span className="font-mono text-[12px] text-[#68716B]">—</span>;
}

export function ContractValidator({
  localRules,
  updateRule,
  setLocalRules,
  onClearRules,
  validationResult,
  validationError,
  validating,
  generatingSchema = false,
  rulesSaved,
  savingRules,
  hasContract,
  canPersistRules,
  atlasContractOffline = false,
  database,
  responseStatus = null,
  onGenerate,
  onValidate,
  onSaveRules,
  onClearResult,
}) {
  const persistAllowed =
    canPersistRules !== undefined
      ? canPersistRules
      : hasContract && database === "Database Connected";
  const canSave = persistAllowed && localRules && !rulesSaved;

  return (
    <div className="space-y-6">
      {/* Schema & Rule Action Toolbar */}
      <div className="rounded-[6px] border border-[#C8C9BE] bg-[var(--rr-surface)] p-4 sm:p-5">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
          <div className="min-w-0">
            <h3 className="text-[16px] font-semibold text-[var(--rr-graphite)]">
              Schema &amp; Validation Rules
            </h3>
            <p className="mt-1 max-w-2xl text-[13px] leading-[1.5] text-[#4E5751] sm:text-[14px]">
              Generate draft rules from the live response, tune required flags
              and types, then validate. A single sample cannot infer every
              optional field.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onGenerate}
              disabled={generatingSchema}
              aria-busy={generatingSchema}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-[4px] border border-[#BFC2B6] bg-[var(--rr-surface)] px-3.5 py-2 text-[13px] font-semibold text-[var(--rr-graphite)] transition hover:border-[var(--rr-graphite)] hover:bg-[var(--rr-sunken)] disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--rr-graphite)] sm:text-[14px]"
            >
              <svg
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
                className="size-3.5 shrink-0"
              >
                <path d="M5.5 3.5H3.5v9h2M10.5 3.5h2v9h-2M8 5.5v5" />
              </svg>
              <span>
                {generatingSchema ? "Generating..." : "Generate from response"}
              </span>
            </button>

            {localRules && (
              <>
                <button
                  type="button"
                  onClick={onValidate}
                  disabled={validating}
                  aria-busy={validating}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-[4px] border border-[var(--rr-graphite)] bg-[var(--rr-graphite)] px-4 py-2 text-[13px] font-semibold text-[var(--rr-radar-lime)] transition hover:bg-[var(--rr-graphite-secondary)] disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--rr-graphite)] sm:text-[14px]"
                >
                  {validating ? "Validating..." : "Validate Response →"}
                </button>

                {canSave && (
                  <button
                    type="button"
                    onClick={onSaveRules}
                    disabled={savingRules}
                    aria-busy={savingRules}
                    className="inline-flex min-h-[40px] items-center rounded-[4px] border border-[var(--rr-graphite)] bg-[var(--rr-radar-lime)] px-3.5 py-2 text-[13px] font-semibold text-[var(--rr-graphite)] transition hover:bg-[#CCE85E] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--rr-graphite)] sm:text-[14px]"
                  >
                    {savingRules ? "Saving rules..." : "Save rules to contract"}
                  </button>
                )}

                {rulesSaved && (
                  <span className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[4px] border border-[#96B332] bg-[#EEF5D3] px-3 py-1.5 font-mono text-[12px] font-semibold text-[#2B3D05]">
                    <svg
                      viewBox="0 0 16 16"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                      className="size-3.5"
                    >
                      <path d="M3.5 8.5 6.5 11.5 12.5 5" />
                    </svg>
                    <span>Rules saved</span>
                  </span>
                )}

                {!persistAllowed && (
                  <span className="inline-flex min-h-[36px] items-center rounded-[4px] border border-[#D97706]/50 bg-[#FEF3C7] px-3 py-1.5 text-[12.5px] font-medium text-[#78350F]">
                    {atlasContractOffline
                      ? "Atlas unavailable — reconnect to save rules"
                      : "Save baseline first to persist rules"}
                  </span>
                )}
              </>
            )}
          </div>
        </div>

        {validating && (
          <div
            role="status"
            className="mt-4 rounded-[4px] border border-[#C8C9BE] bg-[var(--rr-signal-paper)] px-4 py-3 font-mono text-[13px] font-medium text-[var(--rr-graphite)]"
          >
            Validation in progress...
          </div>
        )}

        {!validating && !validationResult && !validationError && localRules && (
          <p className="mt-3 font-mono text-[12px] text-[#4E5751]">
            Validation not run yet for the current response and rules.
          </p>
        )}

        {validationError && (
          <div
            role="alert"
            className="mt-4 rounded-[4px] border border-[#B84531]/45 bg-[#F2765B]/15 px-4 py-3 text-[13px] font-medium text-[#8F2916]"
          >
            <strong className="mr-1.5 font-mono text-[12px] uppercase tracking-[0.04em]">
              Validation unavailable:
            </strong>
            <span>{validationError}</span>
          </div>
        )}
      </div>

      {/* Rule Editor */}
      {localRules ? (
        <div className="overflow-hidden rounded-[6px] border border-[#C8C9BE] bg-[var(--rr-surface)]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--rr-border)] px-5 py-3.5">
            <span className="font-mono text-[12px] font-semibold uppercase tracking-[0.07em] text-[#4E5751]">
              Field Rules ({localRules.length})
            </span>
            <button
              type="button"
              onClick={() => {
                if (onClearRules) {
                  onClearRules();
                } else {
                  setLocalRules?.(null);
                  onClearResult?.();
                }
              }}
              className="font-mono text-[12px] font-semibold text-[#4E5751] underline decoration-[#BFC2B6] underline-offset-2 transition hover:text-[#8F2916]"
            >
              Clear rules
            </button>
          </div>

          {/* Desktop Rule Table */}
          <div className="hidden overflow-x-auto lg:block">
            <table className="w-full min-w-[780px] border-collapse text-left">
              <thead className="border-b border-[var(--rr-border)] bg-[var(--rr-sunken)]/70 font-mono text-[12px] uppercase tracking-[0.07em] text-[#4E5751]">
                <tr>
                  <th className="px-5 py-3 font-semibold">Field Path</th>
                  <th className="px-4 py-3 font-semibold">Type</th>
                  <th className="px-4 py-3 font-semibold">Required</th>
                  <th className="px-4 py-3 font-semibold">Allowed Values</th>
                  <th className="px-5 py-3 font-semibold">
                    Extra / Item Policy
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--rr-border)]">
                {localRules.map((rule, i) => {
                  const pathLabel = rule.path || "(root)";
                  return (
                    <tr
                      key={`${rule.path}-${i}`}
                      className="transition-colors hover:bg-[var(--rr-signal-paper)]/60"
                    >
                      <td className="max-w-[260px] px-5 py-3.5">
                        <code className="inline-block max-w-full break-all rounded-[4px] border border-[var(--rr-border)] bg-[var(--rr-signal-paper)] px-2 py-1 font-mono text-[13px] font-semibold text-[var(--rr-graphite)]">
                          {pathLabel}
                        </code>
                      </td>
                      <td className="px-4 py-3.5">
                        <select
                          aria-label={`Type for ${pathLabel}`}
                          value={rule.type || "any"}
                          onChange={(e) =>
                            updateRule(i, "type", e.target.value)
                          }
                          className="min-h-[34px] rounded-[4px] border border-[#BFC2B6] bg-[#FAF9F3] px-2.5 py-1 font-mono text-[12.5px] text-[var(--rr-graphite)] outline-none focus:border-[var(--rr-graphite)]"
                        >
                          {TYPE_OPTIONS.map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-4 py-3.5">
                        <label className="inline-flex cursor-pointer items-center gap-2 text-[13px]">
                          <input
                            type="checkbox"
                            checked={Boolean(rule.required)}
                            onChange={(e) =>
                              updateRule(i, "required", e.target.checked)
                            }
                            className="size-4 accent-[#17211F]"
                          />
                          <span
                            className={
                              rule.required
                                ? "font-semibold text-[#2B3D05]"
                                : "font-medium text-[#4E5751]"
                            }
                          >
                            {rule.required ? "Required" : "Optional"}
                          </span>
                        </label>
                      </td>
                      <td className="px-4 py-3.5">
                        <AllowedValuesInput
                          allowedValues={rule.allowedValues}
                          pathLabel={pathLabel}
                          onCommit={(val) =>
                            updateRule(i, "allowedValues", val)
                          }
                        />
                      </td>
                      <td className="px-5 py-3.5">
                        <PolicyControl
                          rule={rule}
                          onUpdate={(field, val) => updateRule(i, field, val)}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Tablet & Mobile Rule Cards */}
          <div className="divide-y divide-[var(--rr-border)] lg:hidden">
            {localRules.map((rule, i) => {
              const pathLabel = rule.path || "(root)";
              return (
                <div key={`${rule.path}-${i}`} className="space-y-3 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <code className="max-w-full break-all rounded-[4px] border border-[var(--rr-border)] bg-[var(--rr-signal-paper)] px-2 py-1 font-mono text-[13px] font-semibold text-[var(--rr-graphite)]">
                      {pathLabel}
                    </code>
                    <label className="inline-flex cursor-pointer items-center gap-2 text-[13px]">
                      <input
                        type="checkbox"
                        checked={Boolean(rule.required)}
                        onChange={(e) =>
                          updateRule(i, "required", e.target.checked)
                        }
                        className="size-4 accent-[#17211F]"
                      />
                      <span
                        className={
                          rule.required
                            ? "font-semibold text-[#2B3D05]"
                            : "font-medium text-[#4E5751]"
                        }
                      >
                        {rule.required ? "Required" : "Optional"}
                      </span>
                    </label>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <span className="mb-1 block font-mono text-[11px] font-semibold uppercase text-[#4E5751]">
                        Type
                      </span>
                      <select
                        aria-label={`Type for ${pathLabel}`}
                        value={rule.type || "any"}
                        onChange={(e) => updateRule(i, "type", e.target.value)}
                        className="min-h-[38px] w-full rounded-[4px] border border-[#BFC2B6] bg-[#FAF9F3] px-2.5 py-1 font-mono text-[13px] text-[var(--rr-graphite)]"
                      >
                        {TYPE_OPTIONS.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <span className="mb-1 block font-mono text-[11px] font-semibold uppercase text-[#4E5751]">
                        Extra / Item Policy
                      </span>
                      <PolicyControl
                        rule={rule}
                        onUpdate={(field, val) => updateRule(i, field, val)}
                      />
                    </div>
                  </div>

                  <div>
                    <span className="mb-1 block font-mono text-[11px] font-semibold uppercase text-[#4E5751]">
                      Allowed Values
                    </span>
                    <AllowedValuesInput
                      allowedValues={rule.allowedValues}
                      pathLabel={pathLabel}
                      onCommit={(val) => updateRule(i, "allowedValues", val)}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="rounded-[6px] border border-[#C8C9BE] bg-[var(--rr-surface)] px-6 py-8 text-center">
          <h4 className="text-[16px] font-semibold text-[var(--rr-graphite)]">
            No validation rules configured
          </h4>
          <p className="mx-auto mt-1.5 max-w-md text-[14px] text-[#4E5751]">
            Click{" "}
            <strong className="text-[var(--rr-graphite)]">
              Generate from response
            </strong>{" "}
            above to create a draft schema, or load a saved contract with rules.
          </p>
        </div>
      )}

      {/* Validation Results */}
      {validationResult && (() => {
        const outcome = getValidationOutcome(validationResult);
        const isSkipped = outcome === "skipped";
        const isPassed = outcome === "passed";
        const summary = validationResult.summary || { total: 0, passed: 0, failed: 0, warnings: 0 };
        const issues = Array.isArray(validationResult.issues) ? validationResult.issues : [];
        const skippedMessage = getValidationMessage(validationResult, "skipped");
        return (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h4 className="text-[17px] font-semibold text-[var(--rr-graphite)]">
                Validation Result
              </h4>
              <p className="mt-0.5 text-[13px] text-[#4E5751] sm:text-[14px]">
                {isSkipped
                  ? skippedMessage
                  : getValidationMessage(validationResult, outcome)}
                {!isSkipped && summary.warnings > 0 &&
                  ` · ${summary.warnings} warning${summary.warnings === 1 ? "" : "s"}.`}
              </p>
            </div>
            <button
              type="button"
              onClick={onClearResult}
              className="font-mono text-[12px] font-semibold text-[#4E5751] underline decoration-[#BFC2B6] underline-offset-2 transition hover:text-[var(--rr-graphite)]"
            >
              Dismiss result
            </button>
          </div>

          {/* Separate HTTP status notice when non-2xx passes/fails/skips validation */}
          {typeof responseStatus === "number" && !isHttp2xx(responseStatus) && (
            <div
              role="alert"
              className="rounded-[6px] border border-[#B84531]/50 bg-[#F2765B]/15 px-5 py-3.5 text-[13.5px] leading-[1.5] text-[#7D2212]"
            >
              <strong>Target returned HTTP {responseStatus} (non-2xx).</strong>{" "}
              Rule validation inspects the JSON payload only and does not
              indicate an overall successful API response.
            </div>
          )}

          {/* Overall Verdict Banner */}
          <div
            role="status"
            className={`flex items-start gap-3 rounded-[6px] border px-5 py-4 ${
              isSkipped
                ? "border-[#BFC2B6] bg-[var(--rr-sunken)]/70 text-[var(--rr-graphite)]"
                : isPassed
                  ? "border-[#96B332] bg-[#EEF5D3]/70 text-[#253404]"
                  : "border-[#B84531]/50 bg-[#F2765B]/15 text-[#7D2212]"
            }`}
          >
            <span
              aria-hidden="true"
              className={`mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-[4px] border font-mono text-[13px] font-bold ${
                isSkipped
                  ? "border-[#9EA297] bg-[var(--rr-surface)] text-[#4E5751]"
                  : isPassed
                    ? "border-[#96B332] bg-[#FAF9F3] text-[#2B3D05]"
                    : "border-[#B84531] bg-[#FAF9F3] text-[#8F2916]"
              }`}
            >
              {isSkipped ? "—" : isPassed ? "✓" : "!"}
            </span>
            <div>
              <strong className="block font-mono text-[14px] font-semibold tracking-[0.04em]">
                {isSkipped
                  ? "VALIDATION SKIPPED"
                  : `CONTRACT ${isPassed ? "PASSED" : "FAILED"}`}
              </strong>
              <span className="mt-0.5 block text-[13px] leading-[1.45] sm:text-[14px]">
                {isSkipped
                  ? `${skippedMessage} Generate draft rules or load a saved contract with rules to run validation.`
                  : isPassed
                    ? "The live response satisfies every active validation rule."
                    : `${summary.failed} failed rule${summary.failed === 1 ? "" : "s"} must be resolved.`}
              </span>
            </div>
          </div>

          {!isSkipped && (
            <>
              {/* Integrated 4-cell Summary Strip */}
              <div className="grid grid-cols-2 divide-y divide-[var(--rr-border)] rounded-[6px] border border-[#C8C9BE] bg-[var(--rr-surface)] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
                <div className="px-4 py-4">
                  <span className="block font-mono text-[11px] font-semibold uppercase tracking-[0.07em] text-[#4E5751]">
                    Rules Checked
                  </span>
                  <strong className="mt-1.5 block font-mono text-[26px] font-semibold leading-none tabular-nums text-[var(--rr-graphite)]">
                    {summary.total}
                  </strong>
                </div>
                <div className="px-4 py-4">
                  <span className="block font-mono text-[11px] font-semibold uppercase tracking-[0.07em] text-[#4E5751]">
                    Passed
                  </span>
                  <strong className="mt-1.5 block font-mono text-[26px] font-semibold leading-none tabular-nums text-[#2B3D05]">
                    {summary.passed}
                  </strong>
                </div>
                <div className="px-4 py-4">
                  <span className="block font-mono text-[11px] font-semibold uppercase tracking-[0.07em] text-[#4E5751]">
                    Failed
                  </span>
                  <strong
                    className={`mt-1.5 block font-mono text-[26px] font-semibold leading-none tabular-nums ${
                      summary.failed > 0
                        ? "text-[#B84531]"
                        : "text-[var(--rr-graphite)]"
                    }`}
                  >
                    {summary.failed}
                  </strong>
                </div>
                <div className="px-4 py-4">
                  <span className="block font-mono text-[11px] font-semibold uppercase tracking-[0.07em] text-[#4E5751]">
                    Warnings
                  </span>
                  <strong
                    className={`mt-1.5 block font-mono text-[26px] font-semibold leading-none tabular-nums ${
                      summary.warnings > 0
                        ? "text-[#92400E]"
                        : "text-[var(--rr-graphite)]"
                    }`}
                  >
                    {summary.warnings}
                  </strong>
                </div>
              </div>

              {/* Validation Issues */}
              {issues.length > 0 ? (
                <div className="overflow-hidden rounded-[6px] border border-[#C8C9BE] bg-[var(--rr-surface)]">
                  <div className="border-b border-[var(--rr-border)] px-5 py-3.5">
                    <h5 className="text-[15px] font-semibold text-[var(--rr-graphite)]">
                      Validation Issues ({issues.length})
                    </h5>
                  </div>

                  {/* Desktop Issues Table */}
                  <div className="hidden lg:block">
                    <table className="w-full table-fixed border-collapse text-left">
                      <colgroup>
                        <col className="w-[13%]" />
                        <col className="w-[22%]" />
                        <col className="w-[17%]" />
                        <col className="w-[17%]" />
                        <col className="w-[31%]" />
                      </colgroup>
                      <thead className="border-b border-[var(--rr-border)] bg-[var(--rr-sunken)]/70 font-mono text-[11px] uppercase tracking-[0.07em] text-[#4E5751]">
                        <tr>
                          <th className="px-5 py-3 font-semibold">Severity</th>
                          <th className="px-4 py-3 font-semibold">Path</th>
                          <th className="px-4 py-3 font-semibold">Expected</th>
                          <th className="px-4 py-3 font-semibold">Actual</th>
                          <th className="px-5 py-3 font-semibold">Explanation</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--rr-border)]">
                        {issues.map((issue, i) => {
                          const isErr = issue.severity === "error";
                          return (
                            <tr
                              key={`${issue.path}-${issue.rule}-${i}`}
                              className="align-top transition-colors hover:bg-[var(--rr-signal-paper)]/60"
                            >
                              <td className="px-5 py-3.5">
                                <span
                                  className={`inline-flex items-center gap-1.5 rounded-[3px] border px-2 py-0.5 font-mono text-[11px] font-semibold uppercase ${
                                    isErr
                                      ? "border-[#B84531]/45 bg-[#F2765B]/15 text-[#8F2916]"
                                      : "border-[#D97706]/50 bg-[#FEF3C7] text-[#78350F]"
                                  }`}
                                >
                                  {issue.severity}
                                </span>
                              </td>
                              <td className="px-4 py-3.5">
                                <code className="inline-block max-w-full break-all rounded-[4px] border border-[var(--rr-border)] bg-[var(--rr-signal-paper)] px-2 py-1 font-mono text-[12.5px] font-semibold text-[var(--rr-graphite)]">
                                  {issue.path}
                                </code>
                              </td>
                              <td className="px-4 py-3.5 font-mono text-[12.5px] break-words text-[#4E5751]">
                                {issue.expected}
                              </td>
                              <td className="px-4 py-3.5 font-mono text-[12.5px] break-words text-[#4E5751]">
                                {issue.actual}
                              </td>
                              <td className="px-5 py-3.5 text-[13.5px] leading-[1.45] text-[var(--rr-graphite)]">
                                {issue.explanation}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile & Tablet Issues Stack */}
                  <div className="divide-y divide-[var(--rr-border)] lg:hidden">
                    {issues.map((issue, i) => {
                      const isErr = issue.severity === "error";
                      return (
                        <div
                          key={`${issue.path}-${issue.rule}-${i}`}
                          className="space-y-2 p-4"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <code className="max-w-full break-all rounded-[4px] border border-[var(--rr-border)] bg-[var(--rr-signal-paper)] px-2 py-1 font-mono text-[12.5px] font-semibold text-[var(--rr-graphite)]">
                              {issue.path}
                            </code>
                            <span
                              className={`rounded-[3px] border px-2 py-0.5 font-mono text-[11px] font-semibold uppercase ${
                                isErr
                                  ? "border-[#B84531]/45 bg-[#F2765B]/15 text-[#8F2916]"
                                  : "border-[#D97706]/50 bg-[#FEF3C7] text-[#78350F]"
                              }`}
                            >
                              {issue.severity}
                            </span>
                          </div>
                          <p className="text-[13.5px] leading-[1.45] text-[var(--rr-graphite)]">
                            {issue.explanation}
                          </p>
                          <div className="grid grid-cols-1 gap-2 rounded-[4px] border border-[var(--rr-border)] bg-[var(--rr-signal-paper)]/60 p-2.5 font-mono text-[12px] sm:grid-cols-2">
                            <div className="break-words text-[#4E5751]">
                              <span className="font-semibold text-[var(--rr-graphite)]">
                                Expected:{" "}
                              </span>
                              {issue.expected}
                            </div>
                            <div className="break-words text-[#4E5751]">
                              <span className="font-semibold text-[var(--rr-graphite)]">
                                Actual:{" "}
                              </span>
                              {issue.actual}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="rounded-[6px] border border-[#96B332] bg-[#EEF5D3]/50 px-5 py-4 text-[14px] text-[#2B3D05]">
                  No validation issues found — the response satisfies all configured
                  rules.
                </div>
              )}
            </>
          )}
        </div>
        );
      })()}
    </div>
  );
}
