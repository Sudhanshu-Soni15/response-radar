import { useState } from "react";
import {
  compareStateless,
  createAtlasComparison,
} from "../../services/comparisonsApi";
import { baselineDemo, latestDemo } from "../../utils/constants";
import { pretty, titleFor } from "../../utils/formatters";
import { CompareHeader } from "./components/CompareHeader";
import { ComparisonSummary } from "./components/ComparisonSummary";
import { ComparisonToolbar } from "./components/ComparisonToolbar";
import { DifferenceInspector } from "./components/DifferenceInspector";
import { JsonComparisonWorkspace } from "./components/JsonComparisonWorkspace";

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
  const [editorErrors, setEditorErrors] = useState({
    baseline: "",
    latest: "",
  });

  const handleBaselineChange = (value) => {
    setBaseline(value);
    if (editorErrors.baseline) {
      setEditorErrors((prev) => ({ ...prev, baseline: "" }));
    }
    if (error) setError("");
  };

  const handleLatestChange = (value) => {
    setLatest(value);
    if (editorErrors.latest) {
      setEditorErrors((prev) => ({ ...prev, latest: "" }));
    }
    if (error) setError("");
  };

  const compare = async () => {
    if (loading) return;
    setLoading(true);
    setError("");
    setEditorErrors({ baseline: "", latest: "" });

    let baselineParseError = "";
    let latestParseError = "";
    try {
      JSON.parse(baseline);
    } catch (parseError) {
      baselineParseError = `Invalid JSON: ${parseError.message}`;
    }
    try {
      JSON.parse(latest);
    } catch (parseError) {
      latestParseError = `Invalid JSON: ${parseError.message}`;
    }

    if (baselineParseError || latestParseError) {
      setResult(null);
      setCompareSource("");
      setEditorErrors({
        baseline: baselineParseError,
        latest: latestParseError,
      });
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
      setCompareSource("");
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
    setEditorErrors({ baseline: "", latest: "" });
  };

  const reset = () => {
    setBaseline("{\n  \n}");
    setLatest("{\n  \n}");
    setInputSource("Manual input");
    setResult(null);
    setError("");
    setCompareSource("");
    setEditorErrors({ baseline: "", latest: "" });
  };

  return (
    <div className="space-y-7">
      <CompareHeader />
      <ComparisonToolbar
        inputSource={inputSource}
        loading={loading}
        onLoadDemo={() => setDemo(false)}
        onSimulateChange={() => setDemo(true)}
        onReset={reset}
        onCompare={compare}
      />
      <JsonComparisonWorkspace
        baseline={baseline}
        latest={latest}
        onBaselineChange={handleBaselineChange}
        onLatestChange={handleLatestChange}
        baselineError={editorErrors.baseline}
        latestError={editorErrors.latest}
        globalError={error}
      />
      <ComparisonSummary
        result={result}
        compareSource={compareSource}
        loading={loading}
      />
      <DifferenceInspector result={result} loading={loading} />
    </div>
  );
}
