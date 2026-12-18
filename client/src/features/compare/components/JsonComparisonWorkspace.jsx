import { JsonEditor } from "./JsonEditor";

export function JsonComparisonWorkspace({
  baseline,
  latest,
  onBaselineChange,
  onLatestChange,
  baselineError = "",
  latestError = "",
  globalError = "",
}) {
  return (
    <section aria-label="JSON comparison editors" className="space-y-4">
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <JsonEditor
          title="Baseline Response"
          fileName="baseline.json"
          role="baseline"
          value={baseline}
          onChange={onBaselineChange}
          errorMessage={baselineError}
        />
        <JsonEditor
          title="Latest Response"
          fileName="latest.json"
          role="latest"
          value={latest}
          onChange={onLatestChange}
          errorMessage={latestError}
        />
      </div>

      {globalError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[6px] border border-[#B84531]/45 bg-[#F2765B]/15 px-4 py-3 text-[13px] font-medium leading-[1.5] text-[#8F2916] sm:text-[14px]"
        >
          <svg
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            aria-hidden="true"
            className="mt-0.5 size-4 shrink-0 text-[#B84531]"
          >
            <circle cx="8" cy="8" r="6" />
            <path d="M8 5v3.5M8 11h.01" />
          </svg>
          <span>{globalError}</span>
        </div>
      )}
    </section>
  );
}
