import { useEffect, useMemo, useState } from "react";
import { AppShell } from "./AppShell";
import { ComparePage } from "../features/compare/ComparePage";
import { DashboardPage } from "../features/dashboard/DashboardPage";
import { EndpointsPage } from "../features/endpoints/EndpointsPage";
import { HistoryPage } from "../features/history/HistoryPage";
import { LiveApiPage } from "../features/live-api/LiveApiPage";
import { PerformancePage } from "../features/performance/PerformancePage";
import { SettingsPage } from "../features/settings/SettingsPage";
import { TestSuitesPage } from "../features/test-suites/TestSuitesPage";
import { fetchHealth, fetchSavedComparisons } from "../services/apiClient";
import {
  HISTORY_KEY,
  baselineDemo,
  latestDemo,
  safeHistory,
} from "../utils/constants";
import { pretty, titleFor } from "../utils/formatters";

export function App() {
  const [page, setPage] = useState("Dashboard");
  const [baseline, setBaseline] = useState(() => pretty(baselineDemo));
  const [latest, setLatest] = useState(() => pretty(latestDemo));
  const [result, setResult] = useState(null);
  const [history, setHistory] = useState(safeHistory);
  const [storage, setStorage] = useState("localStorage fallback");
  const [connection, setConnection] = useState("Checking");
  const [database, setDatabase] = useState("Unavailable");
  const [inputSource, setInputSource] = useState("Demo");
  const [compareSource, setCompareSource] = useState("");
  const [compareError, setCompareError] = useState("");
  const [helpOpen, setHelpOpen] = useState(false);
  const [pendingEndpointSelection, setPendingEndpointSelection] = useState(null);

  const loadLocal = () => {
    setStorage("localStorage fallback");
    setHistory(safeHistory());
  };

  const loadAtlas = async () => {
    const comparisons = await fetchSavedComparisons();
    setStorage("MongoDB Atlas");
    setHistory(comparisons);
  };

  const checkConnection = async () => {
    setConnection("Checking");
    try {
      const data = await fetchHealth();
      setConnection("Backend Connected");
      if (data.database?.connected) {
        setDatabase("Database Connected");
        try {
          await loadAtlas();
        } catch {
          setDatabase("Unavailable");
          loadLocal();
        }
      } else {
        setDatabase("Unavailable");
        loadLocal();
      }
    } catch {
      setConnection("Unavailable");
      setDatabase("Unavailable");
      loadLocal();
    }
  };

  useEffect(() => {
    let cancelled = false;
    fetchHealth()
      .then(async (data) => {
        if (cancelled) return;
        setConnection("Backend Connected");
        if (data.database?.connected) {
          setDatabase("Database Connected");
          try {
            const comparisons = await fetchSavedComparisons();
            if (!cancelled) {
              setStorage("MongoDB Atlas");
              setHistory(comparisons);
            }
          } catch {
            if (!cancelled) {
              setDatabase("Unavailable");
              loadLocal();
            }
          }
        } else {
          setDatabase("Unavailable");
          loadLocal();
        }
      })
      .catch(() => {
        if (!cancelled) {
          setConnection("Unavailable");
          setDatabase("Unavailable");
          loadLocal();
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (storage === "localStorage fallback") {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
    }
  }, [history, storage]);

  const stats = useMemo(
    () => ({
      total: history.length,
      breaking: history.reduce(
        (sum, item) => sum + (item.result.summary.breaking || 0),
        0,
      ),
      added: history.reduce(
        (sum, item) => sum + (item.result.summary.added || 0),
        0,
      ),
    }),
    [history],
  );

  const goCompare = () => {
    setPage("Compare");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const goLiveApi = () => {
    setPage("Live API");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const openEndpointInLiveApi = (endpoint) => {
    setPendingEndpointSelection({
      id: endpoint?.id || endpoint?.endpointId || null,
      endpoint,
      nonce: Date.now(),
    });
    goLiveApi();
  };

  const addLocalComparison = (
    nextResult,
    source,
    savedBaseline,
    savedLatest,
  ) => {
    const record = {
      id: `local-${Date.now()}-${Math.random().toString(16).slice(2)}`,
      name: titleFor(),
      title: titleFor(),
      timestamp: new Date().toISOString(),
      baseline: savedBaseline,
      latest: savedLatest,
      result: nextResult,
      source,
    };
    setStorage("localStorage fallback");
    setHistory((items) => [record, ...items].slice(0, 50));
    return record;
  };

  const viewComparison = (item) => {
    setBaseline(
      typeof item.baseline === "string"
        ? item.baseline
        : pretty(item.baseline),
    );
    setLatest(
      typeof item.latest === "string" ? item.latest : pretty(item.latest),
    );
    setResult(item.result);
    setCompareSource(
      storage === "MongoDB Atlas"
        ? "Loaded from Atlas"
        : "Loaded from local history",
    );
    goCompare();
  };

  return (
    <AppShell
      page={page}
      setPage={setPage}
      connection={connection}
      database={database}
      helpOpen={helpOpen}
      onOpenHelp={() => setHelpOpen(true)}
      onCloseHelp={() => setHelpOpen(false)}
    >
      {page === "Dashboard" && (
        <DashboardPage
          stats={stats}
          history={history}
          storage={storage}
          connection={connection}
          database={database}
          onCompare={goCompare}
          onLiveApi={goLiveApi}
          onView={viewComparison}
        />
      )}
      {page === "Endpoints" && (
        <EndpointsPage
          database={database}
          onOpenInLiveApi={openEndpointInLiveApi}
        />
      )}
      {page === "Compare" && (
        <ComparePage
          baseline={baseline}
          latest={latest}
          result={result}
          inputSource={inputSource}
          compareSource={compareSource}
          error={compareError}
          database={database}
          setBaseline={setBaseline}
          setLatest={setLatest}
          setResult={setResult}
          setInputSource={setInputSource}
          setCompareSource={setCompareSource}
          setError={setCompareError}
          onAtlasComparisonSaved={(comparison) =>
            setHistory((items) => [comparison, ...items])
          }
          onLocalComparisonSaved={addLocalComparison}
        />
      )}
      {page === "Live API" && (
        <LiveApiPage
          database={database}
          setStorage={setStorage}
          setHistory={setHistory}
          initialEndpointSelection={pendingEndpointSelection}
          onConsumeEndpointSelection={() => setPendingEndpointSelection(null)}
        />
      )}
      {page === "History" && (
        <HistoryPage
          history={history}
          storage={storage}
          database={database}
          onView={viewComparison}
          onHistoryCleared={() => setHistory([])}
          onClearError={setCompareError}
        />
      )}
      {page === "Settings" && (
        <SettingsPage
          connection={connection}
          database={database}
          storage={storage}
          onCheck={checkConnection}
        />
      )}
      {page === "Test Suites" && <TestSuitesPage database={database} />}
      {page === "Performance" && <PerformancePage />}
    </AppShell>
  );
}

export default App;
