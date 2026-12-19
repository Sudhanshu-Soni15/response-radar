import { useEffect, useRef, useState } from "react";
import {
  compareStateless,
  createAtlasComparison,
} from "../../../services/comparisonsApi";
import { CONTRACTS_KEY, safeContracts } from "../../../utils/constants";
import { normalizeUrl } from "../../../utils/formatters";
import {
  deleteContractApi,
  executeLiveRequest,
  fetchContracts,
  generateSchemaApi,
  refreshContractsList,
  saveContractBaselineApi,
  saveContractRulesApi,
  updateContractLastComparison,
  validateResponseApi,
} from "../api";

export function useLiveApi({ database, setStorage, setHistory }) {
  const inFlightController = useRef(null);
  const liveRequestSequence = useRef(0);
  const [url, setLiveUrl] = useState(
    "https://jsonplaceholder.typicode.com/users/1",
  );
  const [endpointName, setEndpointName] = useState("");
  const [loading, setLoading] = useState(false);
  const [resp, setResp] = useState(null);
  const [liveError, setLiveError] = useState("");
  const [liveBaseline, setLiveBaseline] = useState(null);
  const [comparison, setComparison] = useState(null);
  const [comparisonContext, setComparisonContext] = useState(null);
  const [jsonCollapsed, setJsonCollapsed] = useState(false);
  const [headersOpen, setHeadersOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [saving, setSaving] = useState(false);
  const [contracts, setContracts] = useState(safeContracts);
  const [contractsLoadedForDb, setContractsLoadedForDb] = useState("");
  const [contractsError, setContractsError] = useState("");
  const [baselineFeedback, setBaselineFeedback] = useState("");
  const contractsLoading =
    database === "Database Connected" &&
    contractsLoadedForDb !== database &&
    !contractsError;

  // Contract Validator state
  const [showValidator, setShowValidator] = useState(true);
  const [validationResult, setValidationResult] = useState(null);
  const [validating, setValidating] = useState(false);
  const [validationError, setValidationError] = useState("");
  const [savingRules, setSavingRules] = useState(false);
  const [rulesSaved, setRulesSaved] = useState(false);
  const [localRules, setLocalRules] = useState(null);

  useEffect(() => {
    return () => {
      if (inFlightController.current) {
        inFlightController.current.abort();
        inFlightController.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (database !== "Database Connected") return;
    let cancelled = false;
    fetchContracts()
      .then((data) => {
        if (!cancelled) {
          setContractsError("");
          if (data.success && Array.isArray(data.contracts)) {
            setContracts(data.contracts);
          }
          setContractsLoadedForDb(database);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setContractsError(
            err?.message || "Saved contracts could not be loaded from Atlas.",
          );
          setContractsLoadedForDb(database);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [database]);

  // When a contract is loaded, populate its validation rules into the editor
  const loadValidationRulesFromContract = (c) => {
    if (Array.isArray(c.validationRules) && c.validationRules.length > 0) {
      setLocalRules(c.validationRules);
      setRulesSaved(true);
    } else {
      setLocalRules(null);
      setRulesSaved(false);
    }
    setValidationResult(null);
    setValidationError("");
  };

  const handleUrlChange = (newUrl) => {
    setLiveUrl(newUrl);

    if (inFlightController.current) {
      inFlightController.current.abort();
      inFlightController.current = null;
    }
    ++liveRequestSequence.current;
    setLoading(false);

    setResp(null);
    setComparison(null);
    setComparisonContext(null);
    setValidationResult(null);
    setValidationError("");
    setLiveError("");
    setBaselineFeedback("");

    const matchingContract = contracts.find(
      (c) => normalizeUrl(c.url) === normalizeUrl(newUrl),
    );
    if (matchingContract) {
      setEndpointName(matchingContract.name);
      setLiveBaseline({
        name: matchingContract.name,
        url: matchingContract.url,
        body: matchingContract.baseline,
        status: matchingContract.baselineStatus,
        savedAt: matchingContract.updatedAt || matchingContract.savedAt,
        id: matchingContract.id,
        contractId: matchingContract.id?.startsWith("local-")
          ? null
          : matchingContract.id,
        storage: matchingContract.id?.startsWith("local-")
          ? "Local"
          : database === "Database Connected"
            ? "MongoDB Atlas"
            : "Local",
        isJson: true,
      });
      loadValidationRulesFromContract(matchingContract);
    } else {
      setLocalRules(null);
      setRulesSaved(false);
    }
  };

  const send = async () => {
    const requestUrl = url.trim();
    if (!requestUrl) {
      setLiveError("Enter a URL to test.");
      return;
    }
    const requestEndpointName = endpointName.trim();

    if (inFlightController.current) {
      inFlightController.current.abort();
    }
    const controller = new AbortController();
    inFlightController.current = controller;

    const requestSequence = ++liveRequestSequence.current;
    setLoading(true);
    setLiveError("");
    setBaselineFeedback("");
    setResp(null);
    setComparison(null);
    setComparisonContext(null);
    setValidationResult(null);
    setValidationError("");
    try {
      const { ok, data: d } = await executeLiveRequest(
        requestUrl,
        controller.signal,
      );
      if (requestSequence !== liveRequestSequence.current) return;
      if (!ok) throw new Error(d.error || "Request failed.");
      let parsed = null;
      let isJson = false;
      try {
        parsed = JSON.parse(d.body);
        isJson = true;
      } catch {
        // A non-JSON response is displayed as plain text.
        parsed = null;
        isJson = false;
      }
      setResp({
        ...d,
        parsed,
        isJson,
        url: requestUrl,
        endpointName: requestEndpointName,
      });
    } catch (e) {
      if (
        e.name === "AbortError" ||
        requestSequence !== liveRequestSequence.current
      ) {
        return;
      }
      setLiveError(
        e instanceof TypeError
          ? "Backend server is unavailable. Start it with 'npm run dev' in the server directory."
          : e.message || "Request failed.",
      );
    } finally {
      if (requestSequence === liveRequestSequence.current) {
        setLoading(false);
        inFlightController.current = null;
      }
    }
  };

  const sameSelectedUrl = Boolean(
    liveBaseline?.url &&
      resp?.url &&
      normalizeUrl(liveBaseline.url) === normalizeUrl(resp.url),
  );

  const saveAsBaseline = async () => {
    if (!resp || !resp.url) return;
    setSaving(true);
    setLiveError("");
    setBaselineFeedback("");
    const responseUrl = resp.url.trim();
    const responseName =
      resp.endpointName || endpointName.trim() || responseUrl;
    const entry = {
      name: responseName,
      url: responseUrl,
      body: resp.isJson ? resp.parsed : resp.body,
      status: resp.status,
      savedAt: new Date().toISOString(),
      isJson: resp.isJson,
    };
    const isSameUrl = Boolean(
      liveBaseline?.url &&
        normalizeUrl(liveBaseline.url) === normalizeUrl(responseUrl),
    );

    try {
      if (database === "Database Connected") {
        // A selected contract only represents this endpoint while its URL still
        // matches. Editing the URL creates a separate contract instead.
        const contractId = isSameUrl ? liveBaseline?.contractId : null;
        const { ok, data: d } = await saveContractBaselineApi({
          contractId,
          name: entry.name,
          url: entry.url,
          baseline: entry.body,
          baselineStatus: entry.status,
        });
        if (!ok || !d.success || !d.contract?.id) {
          throw new Error(d.error || "Baseline could not be saved.");
        }
        entry.contractId = d.contract.id;
        entry.storage = "MongoDB Atlas";
        // Merge the confirmed saved record immediately, retaining every other
        // contract while a full backend refresh is in progress.
        setContracts((current) => [
          d.contract,
          ...current.filter((contract) => contract.id !== d.contract.id),
        ]);
        setLiveBaseline({ ...entry, contractId: d.contract.id });
        setComparison(null);
        setComparisonContext(null);
        setBaselineFeedback(
          isSameUrl
            ? "Baseline updated in MongoDB Atlas."
            : "Baseline saved to MongoDB Atlas.",
        );
        try {
          const refreshedContracts = await refreshContractsList();
          setContracts(refreshedContracts);
        } catch {
          setLiveError(
            "Baseline saved, but the contract list could not be refreshed.",
          );
        }
      } else {
        entry.storage = "Local";
        const localId = isSameUrl ? liveBaseline?.id : null;
        const saved = {
          id: localId || `local-${Date.now()}`,
          ...entry,
          baseline: entry.body,
          updatedAt: entry.savedAt,
        };
        const next = [
          saved,
          ...contracts.filter((contract) => contract.id !== saved.id),
        ].slice(0, 20);
        localStorage.setItem(CONTRACTS_KEY, JSON.stringify(next));
        setContracts(next);
        setLiveBaseline({ ...entry, id: saved.id });
        setComparison(null);
        setComparisonContext(null);
        setBaselineFeedback(
          isSameUrl
            ? "Baseline updated in LocalStorage (Atlas unavailable)."
            : "Baseline saved to LocalStorage (Atlas unavailable).",
        );
      }
    } catch (error) {
      setBaselineFeedback("");
      setLiveError(error.message || "Baseline could not be saved. Please retry.");
    } finally {
      setSaving(false);
    }
  };

  const compareWithBaseline = async () => {
    if (!liveBaseline?.isJson || !resp?.isJson) return;
    if (normalizeUrl(liveBaseline.url) !== normalizeUrl(resp.url)) {
      setLiveError(
        "Cannot compare: selected baseline belongs to a different URL than the response.",
      );
      return;
    }
    setLiveError("");
    const recordName = `Live API: ${resp.endpointName || endpointName.trim() || liveBaseline.name}`;
    const payload = {
      name: recordName,
      source: "Live API comparison",
      baseline: liveBaseline.body,
      latest: resp.parsed,
      validationRules: localRules || undefined,
    };

    const nextContext = {
      baselineName: liveBaseline.name,
      baselineUrl: liveBaseline.url,
      responseUrl: resp.url,
      baselineSavedAt: liveBaseline.savedAt || null,
    };

    if (database === "Database Connected") {
      try {
        const { ok, data: d } = await createAtlasComparison(payload);
        if (!ok || !d.success || !d.comparison?.result) {
          setComparison(null);
          setComparisonContext(null);
          throw new Error(d.error || "Comparison failed.");
        }
        const backendResult = d.comparison.result;
        setComparison(backendResult);
        setComparisonContext(nextContext);
        setHistory((items) => [d.comparison, ...items]);
        if (liveBaseline.contractId) {
          updateContractLastComparison(
            liveBaseline.contractId,
            backendResult,
          ).catch(() => {
            setLiveError(
              "Comparison saved, but contract metadata could not be updated.",
            );
          });
        }
        return;
      } catch (err) {
        setComparison(null);
        setComparisonContext(null);
        setLiveError(
          err instanceof TypeError
            ? "Backend server is unavailable. Start it with 'npm run dev' in the server directory."
            : err.message || "Comparison failed.",
        );
        return;
      }
    }

    try {
      const { ok, data: d } = await compareStateless(payload);
      if (!ok || !d.success) {
        setComparison(null);
        setComparisonContext(null);
        throw new Error(d.error || "Comparison failed.");
      }
      const backendResult = { changes: d.changes, summary: d.summary };
      setComparison(backendResult);
      setComparisonContext(nextContext);
      const record = {
        id: `live-${Date.now()}-${Math.random().toString(16).slice(2)}`,
        name: recordName,
        baseline: liveBaseline.body,
        latest: resp.parsed,
        result: backendResult,
        source: "Live API comparison",
        timestamp: new Date().toISOString(),
      };
      setStorage("localStorage fallback");
      setHistory((items) => [record, ...items].slice(0, 50));
      if (liveBaseline.contractId) {
        updateContractLastComparison(
          liveBaseline.contractId,
          backendResult,
        ).catch(() => {});
      }
    } catch (err) {
      setComparison(null);
      setComparisonContext(null);
      setLiveError(
        err instanceof TypeError
          ? "Backend server is unavailable. Start it with 'npm run dev' in the server directory."
          : err.message || "Comparison failed.",
      );
    }
  };

  const loadContract = (c) => {
    if (inFlightController.current) {
      inFlightController.current.abort();
      inFlightController.current = null;
    }
    ++liveRequestSequence.current;
    setLoading(false);

    setLiveUrl(c.url);
    setEndpointName(c.name);
    setLiveBaseline({
      name: c.name,
      url: c.url,
      body: c.baseline,
      status: c.baselineStatus,
      savedAt: c.updatedAt || c.savedAt,
      id: c.id,
      contractId: c.id?.startsWith("local-") ? null : c.id,
      storage: c.id?.startsWith("local-")
        ? "Local"
        : database === "Database Connected"
          ? "MongoDB Atlas"
          : "Local",
      isJson: true,
    });
    setResp(null);
    setComparison(null);
    setComparisonContext(null);
    setLiveError("");
    setBaselineFeedback("");
    loadValidationRulesFromContract(c);
  };

  const deleteContract = async (c) => {
    if (database === "Database Connected") {
      try {
        await deleteContractApi(c.id);
      } catch {
        setLiveError(
          "Could not delete the contract from Atlas. Please retry.",
        );
        return;
      }
    } else {
      const next = contracts.filter((x) => x.id !== c.id);
      localStorage.setItem(CONTRACTS_KEY, JSON.stringify(next));
    }

    setContracts((items) => items.filter((x) => x.id !== c.id));

    if (liveBaseline?.contractId === c.id || liveBaseline?.id === c.id) {
      setLiveBaseline(null);
      setComparison(null);
      setComparisonContext(null);
      setLocalRules(null);
      setRulesSaved(false);
      setBaselineFeedback("");
    }
  };

  const copyBody = () => {
    if (!resp) return;
    navigator.clipboard.writeText(
      resp.isJson ? JSON.stringify(resp.parsed, null, 2) : resp.body,
    );
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // ── Contract Validator helpers ──────────────────────────────────────────
  const generateSchemaFromResp = async () => {
    if (!resp?.isJson) return;
    try {
      const d = await generateSchemaApi(resp.parsed);
      if (d.success) {
        setLocalRules(d.rules);
        setValidationResult(null);
        setRulesSaved(false);
        setValidationError("");
      } else {
        setValidationError(d.error || "Schema generation failed.");
      }
    } catch {
      setValidationError("Backend unavailable. Schema generation failed.");
    }
  };

  const runValidation = async () => {
    if (!resp?.isJson || !localRules) return;
    setValidating(true);
    setValidationError("");
    try {
      const d = await validateResponseApi(resp.parsed, localRules);
      if (d.success) setValidationResult(d);
      else setValidationError(d.error || "Validation failed.");
    } catch {
      setValidationError("Backend unavailable. Could not validate.");
    }
    setValidating(false);
  };

  const saveRulesToContract = async () => {
    if (!localRules || !liveBaseline?.contractId || !sameSelectedUrl) return;
    setSavingRules(true);
    try {
      const d = await saveContractRulesApi(liveBaseline.contractId, localRules);
      if (d.success) {
        setRulesSaved(true);
        setContracts((cs) =>
          cs.map((c) =>
            c.id === liveBaseline.contractId
              ? { ...c, validationRules: localRules }
              : c,
          ),
        );
      } else {
        setValidationError(d.error || "Rules could not be saved.");
      }
    } catch {
      setValidationError("Backend unavailable. Rules could not be saved.");
    }
    setSavingRules(false);
  };

  const updateRule = (index, field, value) => {
    setLocalRules((prev) =>
      prev.map((r, i) => (i === index ? { ...r, [field]: value } : r)),
    );
    setRulesSaved(false);
  };

  return {
    url,
    endpointName,
    setEndpointName,
    loading,
    resp,
    liveError,
    liveBaseline,
    comparison,
    comparisonContext,
    jsonCollapsed,
    setJsonCollapsed,
    headersOpen,
    setHeadersOpen,
    copied,
    saving,
    contracts,
    contractsLoading,
    contractsError,
    baselineFeedback,
    sameSelectedUrl,
    showValidator,
    setShowValidator,
    validationResult,
    setValidationResult,
    validating,
    validationError,
    savingRules,
    rulesSaved,
    localRules,
    setLocalRules,
    handleUrlChange,
    send,
    saveAsBaseline,
    compareWithBaseline,
    loadContract,
    deleteContract,
    copyBody,
    generateSchemaFromResp,
    runValidation,
    saveRulesToContract,
    updateRule,
  };
}
