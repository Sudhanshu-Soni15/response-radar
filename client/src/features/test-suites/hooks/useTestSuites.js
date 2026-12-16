import { useCallback, useEffect, useRef, useState } from "react";
import { SUITES_KEY, safeSuites } from "../../../utils/constants";
import {
  deleteSuiteApi,
  fetchContractsList,
  fetchSuiteRuns,
  fetchSuites,
  runSuiteApi,
  saveSuiteApi,
} from "../api";

export function useTestSuites(database) {
  const dbUp = database === "Database Connected";
  const [localSuites, setLocalSuites] = useState(safeSuites);
  const [remoteSuites, setRemoteSuites] = useState(null);
  const suites = dbUp && remoteSuites ? remoteSuites : localSuites;
  const [contracts, setContracts] = useState([]);
  const [activeView, setActiveView] = useState("list");
  const [activeRun, setActiveRun] = useState(null);
  const [runHistory, setRunHistory] = useState({});
  const [runTotals, setRunTotals] = useState({});
  const [selectedSuiteId, setSelectedSuiteId] = useState(null);
  const [historyErrors, setHistoryErrors] = useState({});
  const [showForm, setShowForm] = useState(false);
  const [editSuite, setEditSuite] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [running, setRunning] = useState(null);
  const [error, setError] = useState("");
  const [loadingHistory, setLoadingHistory] = useState(null);
  const historyRequestSeq = useRef(0);

  useEffect(() => {
    if (!dbUp) return;
    fetchSuites()
      .then((d) => {
        if (d.success) setRemoteSuites(d.suites);
        else setRemoteSuites(null);
      })
      .catch(() => setRemoteSuites(null));
  }, [dbUp]);

  useEffect(() => {
    if (!dbUp) return;
    fetchContractsList()
      .then((d) => {
        if (d.success) setContracts(d.contracts);
      })
      .catch(() => {});
  }, [dbUp]);

  useEffect(() => {
    if (suites.length > 0) {
      setSelectedSuiteId((curr) =>
        curr && suites.some((s) => s.id === curr) ? curr : suites[0].id,
      );
    } else {
      setSelectedSuiteId(null);
    }
  }, [suites]);

  const persist = (updated) => {
    setLocalSuites(updated);
    if (!dbUp) localStorage.setItem(SUITES_KEY, JSON.stringify(updated));
  };

  const loadHistory = useCallback(
    async (suiteOrId) => {
      const suiteId =
        typeof suiteOrId === "object" && suiteOrId !== null
          ? suiteOrId.id
          : suiteOrId;
      if (!dbUp || !suiteId) return;
      const seq = ++historyRequestSeq.current;
      setLoadingHistory(suiteId);
      try {
        const { ok, data: d } = await fetchSuiteRuns(suiteId);
        if (seq !== historyRequestSeq.current) return;
        if (!ok || !d.success) {
          throw new Error(d.error || "Could not load suite run history.");
        }
        setRunHistory((prev) => ({ ...prev, [suiteId]: d.runs }));
        setRunTotals((prev) => ({
          ...prev,
          [suiteId]: typeof d.total === "number" ? d.total : d.runs.length,
        }));
        setHistoryErrors((prev) => {
          const next = { ...prev };
          delete next[suiteId];
          return next;
        });
      } catch (e) {
        if (seq !== historyRequestSeq.current) return;
        setRunHistory((prev) => ({ ...prev, [suiteId]: [] }));
        setRunTotals((prev) => ({ ...prev, [suiteId]: 0 }));
        setHistoryErrors((prev) => ({
          ...prev,
          [suiteId]: e.message || "Could not load suite run history.",
        }));
      } finally {
        if (seq === historyRequestSeq.current) {
          setLoadingHistory(null);
        }
      }
    },
    [dbUp],
  );

  useEffect(() => {
    if (selectedSuiteId && dbUp) {
      loadHistory(selectedSuiteId);
    }
  }, [selectedSuiteId, dbUp, loadHistory]);

  const handleSaveSuite = async ({ name, description, contractIds }) => {
    if (!dbUp) {
      const suite = {
        id: `local-${Date.now()}`,
        name,
        description,
        contractIds,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      const updated = editSuite
        ? suites.map((s) =>
            s.id === editSuite.id ? { ...suite, id: editSuite.id } : s,
          )
        : [suite, ...suites];
      persist(updated);
      setShowForm(false);
      setEditSuite(null);
      return;
    }
    const d = await saveSuiteApi(editSuite?.id, {
      name,
      description,
      contractIds,
    });
    if (!d.success) throw new Error(d.error || "Could not save suite.");
    setRemoteSuites((prev) =>
      editSuite
        ? (prev || []).map((s) => (s.id === editSuite.id ? d.suite : s))
        : [d.suite, ...(prev || [])],
    );
    setShowForm(false);
    setEditSuite(null);
  };

  const handleDelete = async (suite) => {
    if (!dbUp) {
      const nextSuites = suites.filter((s) => s.id !== suite.id);
      persist(nextSuites);
      setConfirmDelete(null);
      return;
    }
    const d = await deleteSuiteApi(suite.id);
    if (!d.success) {
      setError(d.error || "Could not delete suite.");
      setConfirmDelete(null);
      return;
    }
    setRemoteSuites((prev) => (prev || []).filter((s) => s.id !== suite.id));
    setRunHistory((prev) => {
      const next = { ...prev };
      delete next[suite.id];
      return next;
    });
    setRunTotals((prev) => {
      const next = { ...prev };
      delete next[suite.id];
      return next;
    });
    setHistoryErrors((prev) => {
      const next = { ...prev };
      delete next[suite.id];
      return next;
    });
    setConfirmDelete(null);
  };

  const handleRun = async (suite) => {
    if (!dbUp) {
      setError(
        "Running suites requires a database connection. Please connect to MongoDB Atlas in Settings.",
      );
      return;
    }
    if (running) return;
    setRunning(suite.id);
    setError("");
    try {
      const d = await runSuiteApi(suite.id);
      if (!d.success) {
        setError(d.error || "Suite run failed.");
        return;
      }
      setActiveRun(d.run);
      setActiveView("run-result");
      setRunHistory((prev) => ({
        ...prev,
        [suite.id]: [d.run, ...(prev[suite.id] || [])],
      }));
      setRunTotals((prev) => ({
        ...prev,
        [suite.id]: (prev[suite.id] ?? 0) + 1,
      }));
      loadHistory(suite.id);
    } catch (e) {
      setError(e.message || "Suite run failed.");
    } finally {
      setRunning(null);
    }
  };

  return {
    dbUp,
    suites,
    contracts,
    activeView,
    setActiveView,
    activeRun,
    setActiveRun,
    runHistory,
    runTotals,
    selectedSuiteId,
    setSelectedSuiteId,
    historyErrors,
    showForm,
    setShowForm,
    editSuite,
    setEditSuite,
    confirmDelete,
    setConfirmDelete,
    running,
    error,
    setError,
    loadingHistory,
    loadHistory,
    handleSaveSuite,
    handleDelete,
    handleRun,
  };
}
