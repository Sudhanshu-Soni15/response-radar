import { useState } from "react";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { DiffTable } from "../../components/ui/DiffTable";
import { EmptyState } from "../../components/ui/EmptyState";
import { PageHeader } from "../../components/ui/PageHeader";
import { Stat } from "../../components/ui/Stat";
import {
  compareStateless,
  createAtlasComparison,
} from "../../services/comparisonsApi";
import { baselineDemo, latestDemo } from "../../utils/constants";
import { pretty, titleFor } from "../../utils/formatters";
import { JsonEditor } from "./components/JsonEditor";

export function ComparePage({
  baseline,
  latest,
  result,
  inputSource,
  compareSource,
  error,
  database,
  setBaseline,
  setLatest,
  setResult,
  setInputSource,
  setCompareSource,
  setError,
  onAtlasComparisonSaved,
  onLocalComparisonSaved,
}) {
  const [loading, setLoading] = useState(false);

  const compare = async () => {
    setLoading(true);
    setError("");
    try {
      JSON.parse(baseline);
      JSON.parse(latest);
    } catch (parseError) {
      setResult(null);
      setError(`Invalid JSON: ${parseError.message}`);
      setLoading(false);
      return;
    }
    try {
      if (database === "Database Connected") {
        const { ok, data } = await createAtlasComparison({
          name: titleFor(),
          baseline,
          latest,
          source: inputSource,
        });
        if (!ok) throw new Error(data.error);
        setResult(data.comparison.result);
        setCompareSource("Saved to Atlas");
        onAtlasComparisonSaved(data.comparison);
        return;
      }
      const { ok, data } = await compareStateless({ baseline, latest });
      if (!ok) throw new Error(data.error);
      const comparisonResult = { changes: data.changes, summary: data.summary };
      setResult(comparisonResult);
      onLocalComparisonSaved(comparisonResult, "API comparison", baseline, latest);
      setCompareSource("Saved locally — Atlas unavailable");
    } catch (err) {
      setResult(null);
      setError(
        err instanceof TypeError
          ? "Backend server is unavailable. Start it with 'npm run dev' in the server directory."
          : err.message || "Comparison failed.",
      );
    } finally {
      setLoading(false);
    }
  };

  const setDemo = (changed) => {
    setBaseline(pretty(baselineDemo));
    setLatest(pretty(changed ? latestDemo : baselineDemo));
    setInputSource(changed ? "Simulated demo" : "Demo");
    setResult(null);
    setError("");
    setCompareSource("");
  };

  const reset = () => {
    setBaseline("{\n  \n}");
    setLatest("{\n  \n}");
    setInputSource("Manual input");
    setResult(null);
    setError("");
    setCompareSource("");
  };

  const changes = result?.changes || [];

  return (
    <>
      <PageHeader
        eyebrow="RESPONSE COMPARISON"
        title="Inspect API changes with confidence"
        text="Structural changes only; ordinary values are ignored."
        action={<Button onClick={reset}>Reset</Button>}
      />
      <Card className="p-4 sm:p-6">
        <div className="mb-5 flex flex-wrap justify-between gap-3">
          <div>
            <h2 className="font-bold text-[#1c3951]">Compare responses</h2>
            <p className="mt-1 text-xs text-slate-500">
              Demo data is simulated, never a live API result.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setDemo(false)}>Load Demo</Button>
            <Button onClick={() => setDemo(true)}>Simulate API Change</Button>
            <button
              onClick={compare}
              disabled={loading}
              className="rounded-lg bg-gradient-to-r from-teal-600 to-sky-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-60"
            >
              {loading ? "Comparing…" : "Compare Responses →"}
            </button>
          </div>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <JsonEditor
            title="Baseline Response"
            value={baseline}
            onChange={setBaseline}
            tone="border-t-blue-500"
          />
          <JsonEditor
            title="Latest Response"
            value={latest}
            onChange={setLatest}
            tone="border-t-teal-500"
          />
        </div>
        {error && (
          <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
            {error}
          </div>
        )}
      </Card>
      <div className="mb-4 mt-8">
        <h2 className="font-bold text-[#1c3951]">Change overview</h2>
        <p className="mt-1 text-xs text-slate-500">
          {result
            ? `${changes.length} structural changes · ${compareSource}`
            : "Run a comparison to inspect your response contract."}
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat
          label="Breaking changes"
          value={result?.summary.breaking ?? "—"}
        />
        <Stat label="Fields added" value={result?.summary.added ?? "—"} />
        <Stat
          label="Structure status"
          value={
            result ? (result.summary.unchanged ? "Stable" : "Changed") : "—"
          }
        />
      </div>
      <Card className="mt-6 overflow-hidden">
        <div className="border-b border-slate-100 px-5 py-5">
          <h2 className="font-bold text-[#1c3951]">Detailed differences</h2>
        </div>
        {!result ? (
          <EmptyState
            title="Your results will appear here"
            text="Load a demo or paste two JSON responses, then compare."
          />
        ) : !changes.length ? (
          <EmptyState
            title="No structural changes detected"
            text="Fields and types match."
          />
        ) : (
          <DiffTable changes={changes} />
        )}
      </Card>
    </>
  );
}
