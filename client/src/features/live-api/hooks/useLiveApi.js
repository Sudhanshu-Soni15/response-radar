import { useEffect, useRef, useState } from "react";
import {
  compareStateless,
  createAtlasComparison,
} from "../../../services/comparisonsApi";
import { CONTRACTS_KEY, safeContracts } from "../../../utils/constants";
import {
  getEndpointBaselineStatusCode,
  getEndpointId,
  getEndpointLifecycleStatus,
  getEndpointMethod,
  hasApprovedBaseline,
  isEndpointArchived,
  isLocalEndpointId,
  resolveUrlEditSelection,
} from "../../../utils/endpointRegistry";
import { normalizeUrl } from "../../../utils/formatters";
import {
  approveBaselineVersionApi,
  deleteContractApi,
  executeLiveRequest,
  fetchBaselineVersionDetailApi,
  fetchBaselineVersionsApi,
  fetchContracts,
  generateSchemaApi,
  refreshContractsList,
  saveContractBaselineApi,
  saveContractRulesApi,
  updateContractLastComparison,
  validateEndpointResponseApi,
  validateResponseApi,
} from "../api";
import {
  extractBaselineVersionMeta,
  normalizeBaselineHistoryResponse,
} from "../baselineVersions";
import {
  buildLocalSavedContract,
  createBaselineSaveGuard,
  mergeContractRecord,
  runGuardedBaselineSave,
} from "./baselineSaveGuard";
import { createComparisonGuard, runGuardedComparison } from "./comparisonGuard";
import {
  classifyResponseBody,
  isHttp2xx,
  isStructuredJsonValue,
} from "../responseClassification";
import {
  cloneRules,
  createValidationGuard,
  persistLocalContractRules,
  runGuardedRuleSave,
  runGuardedSchemaGeneration,
  runGuardedValidation,
} from "./validationGuard";

function createVersionHistoryTracker() {
  let historySeq = 0;
  let detailSeq = 0;
  return {
    invalidateAll() {
      historySeq += 1;
      detailSeq += 1;
    },
    invalidateDetail() {
      detailSeq += 1;
    },
    nextHistory() {
      historySeq += 1;
      return historySeq;
    },
    isCurrentHistory(seq) {
      return seq === historySeq;
    },
    nextDetail() {
      detailSeq += 1;
      return detailSeq;
    },
    isCurrentDetail(seq) {
      return seq === detailSeq;
    },
  };
}

export function useLiveApi({
  database,
  setStorage,
  setHistory,
  initialEndpointSelection = null,
  onConsumeEndpointSelection,
}) {
  const inFlightController = useRef(null);
  const liveRequestSequence = useRef(0);
  const consumedSelectionNonceRef = useRef(null);
  const [versionTracker] = useState(createVersionHistoryTracker);
  const [comparisonGuard] = useState(createComparisonGuard);
  const [baselineSaveGuard] = useState(createBaselineSaveGuard);
  const [validationGuard] = useState(createValidationGuard);
  const [url, setLiveUrl] = useState(
    "https://jsonplaceholder.typicode.com/users/1",
  );
  const [endpointName, setEndpointName] = useState("");
  const [urlMatches, setUrlMatches] = useState([]);
  const [loading, setLoading] = useState(false);
  const [resp, setResp] = useState(null);
  const [liveError, setLiveError] = useState("");
  const [liveBaseline, setLiveBaseline] = useState(null);
  const [comparison, setComparison] = useState(null);
  const [comparisonContext, setComparisonContext] = useState(null);
  const [comparing, setComparing] = useState(false);
  const [jsonCollapsed, setJsonCollapsed] = useState(false);
  const [headersOpen, setHeadersOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savingMode, setSavingMode] = useState(null);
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
  const [generatingSchema, setGeneratingSchema] = useState(false);
  const [validationError, setValidationError] = useState("");
  const [savingRules, setSavingRules] = useState(false);
  const [rulesSaved, setRulesSaved] = useState(false);
  const [localRules, setLocalRules] = useState(null);

  // Read-only baseline version history state (Atlas endpoints only)
  const [versionHistoryOpen, setVersionHistoryOpen] = useState(false);
  const [baselineVersions, setBaselineVersions] = useState([]);
  const [baselineVersionsTotal, setBaselineVersionsTotal] = useState(null);
  const [versionsLoading, setVersionsLoading] = useState(false);
  const [versionsError, setVersionsError] = useState("");
  const [selectedVersionDetail, setSelectedVersionDetail] = useState(null);
  const [versionDetailLoading, setVersionDetailLoading] = useState(false);
  const [versionDetailError, setVersionDetailError] = useState("");

  useEffect(() => {
    baselineSaveGuard.activate();
    validationGuard.activate();
    return () => {
      if (inFlightController.current) {
        inFlightController.current.abort();
        inFlightController.current = null;
      }
      comparisonGuard.invalidate();
      baselineSaveGuard.dispose();
      validationGuard.dispose();
      versionTracker.invalidateAll();
    };
  }, [comparisonGuard, baselineSaveGuard, validationGuard, versionTracker]);

  const resetVersionHistory = () => {
    versionTracker.invalidateAll();
    setVersionHistoryOpen(false);
    setBaselineVersions([]);
    setBaselineVersionsTotal(null);
    setVersionsLoading(false);
    setVersionsError("");
    setSelectedVersionDetail(null);
    setVersionDetailLoading(false);
    setVersionDetailError("");
  };

  const loadBaselineVersions = async (contractId, activeVersionId = null) => {
    if (!contractId || isLocalEndpointId(contractId) || database !== "Database Connected") {
      return;
    }
    const seq = versionTracker.nextHistory();
    setVersionsLoading(true);
    setVersionsError("");
    try {
      const { data } = await fetchBaselineVersionsApi(contractId);
      if (!versionTracker.isCurrentHistory(seq)) return;
      const normalized = normalizeBaselineHistoryResponse(data, activeVersionId);
      setBaselineVersions(normalized.versions);
      setBaselineVersionsTotal(normalized.total);
    } catch (err) {
      if (!versionTracker.isCurrentHistory(seq)) return;
      setBaselineVersions([]);
      setBaselineVersionsTotal(null);
      setVersionsError(err?.message || "Baseline history could not be loaded.");
    } finally {
      if (versionTracker.isCurrentHistory(seq)) {
        setVersionsLoading(false);
      }
    }
  };

  const toggleVersionHistory = () => {
    const nextOpen = !versionHistoryOpen;
    setVersionHistoryOpen(nextOpen);
    if (
      nextOpen &&
      liveBaseline?.contractId &&
      !isLocalEndpointId(liveBaseline.contractId) &&
      database === "Database Connected"
    ) {
      loadBaselineVersions(
        liveBaseline.contractId,
        liveBaseline.activeBaselineVersionId,
      );
    }
  };

  const inspectBaselineVersion = async (versionId) => {
    const contractId = liveBaseline?.contractId;
    if (!contractId || !versionId || isLocalEndpointId(contractId) || database !== "Database Connected") {
      return;
    }
    const seq = versionTracker.nextDetail();
    setVersionDetailLoading(true);
    setVersionDetailError("");
    setSelectedVersionDetail(null);
    try {
      const { data } = await fetchBaselineVersionDetailApi(contractId, versionId);
      if (!versionTracker.isCurrentDetail(seq)) return;
      setSelectedVersionDetail(data.version);
    } catch (err) {
      if (!versionTracker.isCurrentDetail(seq)) return;
      setVersionDetailError(err?.message || "Baseline snapshot could not be loaded.");
    } finally {
      if (versionTracker.isCurrentDetail(seq)) {
        setVersionDetailLoading(false);
      }
    }
  };

  const closeVersionDetail = () => {
    versionTracker.invalidateDetail();
    setSelectedVersionDetail(null);
    setVersionDetailLoading(false);
    setVersionDetailError("");
  };

  const invalidateComparison = () => {
    comparisonGuard.invalidate();
    setComparing(false);
  };

  const invalidateBaselineSaveUi = () => {
    baselineSaveGuard.invalidateWorkspace();
    setSaving(false);
    setSavingMode(null);
  };

  const invalidateValidation = () => {
    validationGuard.invalidateWorkspace();
    setValidating(false);
    setGeneratingSchema(false);
    setSavingRules(false);
  };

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
      setLocalRules(cloneRules(c.validationRules));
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
    invalidateComparison();
    invalidateBaselineSaveUi();
    invalidateValidation();
    setComparison(null);
    setComparisonContext(null);
    setValidationResult(null);
    setValidationError("");
    setLiveError("");
    setBaselineFeedback("");

    // Never silently auto-select a contract from a typed URL. Always clear
    // the previous endpoint association and require explicit selection by ID.
    const resolution = resolveUrlEditSelection({ contracts, newUrl });
    resetVersionHistory();
    setLiveBaseline(null);
    setEndpointName("");
    setLocalRules(null);
    setRulesSaved(false);
    setUrlMatches(resolution.matchingEndpoints);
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
    invalidateComparison();
    invalidateBaselineSaveUi();
    invalidateValidation();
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
      const classification = classifyResponseBody(d.body, d.contentType);
      invalidateValidation();
      setValidationResult(null);
      setValidationError("");
      setResp({
        ...d,
        ...classification,
        url: requestUrl,
        endpointName: requestEndpointName,
        responseId: requestSequence,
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

  const saveAsBaseline = async ({ confirmNon2xx = false } = {}) => {
    if (!resp || !resp.url || !resp.isStructuredJson) return;
    if (
      typeof resp.status === "number" &&
      !isHttp2xx(resp.status) &&
      !confirmNon2xx
    ) {
      return;
    }
    const responseUrl = resp.url.trim();
    const responseName =
      resp.endpointName || endpointName.trim() || responseUrl;
    const normalizedResponseUrl = normalizeUrl(responseUrl);
    const isSameUrl = Boolean(
      liveBaseline?.url &&
        normalizeUrl(liveBaseline.url) === normalizedResponseUrl,
    );
    const hasExistingBaseline = isSameUrl && Boolean(liveBaseline?.hasBaseline);
    const contractId = isSameUrl ? liveBaseline?.contractId || null : null;
    const localId =
      isSameUrl && isLocalEndpointId(liveBaseline?.id) ? liveBaseline.id : null;
    const existingId = database === "Database Connected" ? contractId : localId;
    const existingContract = existingId
      ? contracts.find((contract) => getEndpointId(contract) === existingId)
      : null;

    const snapshot = {
      name: isSameUrl && liveBaseline?.name ? liveBaseline.name : responseName,
      url: responseUrl,
      normalizedUrl: normalizedResponseUrl,
      body: resp.parsed,
      status: resp.status,
      contentType: resp.contentType || null,
      savedAt: new Date().toISOString(),
      isJson: resp.isJson,
      isStructuredJson: resp.isStructuredJson,
      isUpdate: hasExistingBaseline,
      contractId,
      localId,
      databaseMode: database,
      existingValidationRules:
        existingContract && Object.hasOwn(existingContract, "validationRules")
          ? Array.isArray(existingContract.validationRules)
            ? existingContract.validationRules.map((rule) =>
                rule && typeof rule === "object" ? { ...rule } : rule,
              )
            : existingContract.validationRules
          : undefined,
      fallbackContracts: contracts,
    };

    const isAtlasSave = snapshot.databaseMode === "Database Connected";

    await runGuardedBaselineSave({
      guard: baselineSaveGuard,
      snapshot,
      onSavingChange: (next, captured) => {
        setSaving(next);
        setSavingMode(next ? (captured.isUpdate ? "update" : "save") : null);
        if (next) {
          invalidateComparison();
          setLiveError("");
          setBaselineFeedback("");
        }
      },
      persist: async (captured) => {
        if (captured.databaseMode === "Database Connected") {
          // Existing registered endpoint: approve a new immutable BaselineVersion
          // through the canonical POST /api/contracts/:id/baselines route.
          if (captured.contractId) {
            const { ok, data: d, status: httpCode } = await approveBaselineVersionApi({
              contractId: captured.contractId,
              body: captured.body,
              capturedUrl: captured.url,
              httpStatus: captured.status,
              contentType: captured.contentType,
            });
            if (!ok || !d.success || !d.contract?.id) {
              const err = new Error(
                httpCode === 409
                  ? d.error || "A newer baseline operation superseded this approval."
                  : d.error || "Baseline version could not be saved.",
              );
              err.stale = httpCode === 409 || Boolean(d.stale);
              throw err;
            }
            return {
              contract: d.contract,
              version: d.version || null,
              contractId: d.contract.id,
              id: d.contract.id,
              storage: "MongoDB Atlas",
            };
          }

          // New standalone URL: create endpoint and immutable v1 on the server.
          const { ok, data: d } = await saveContractBaselineApi({
            contractId: null,
            name: captured.name,
            url: captured.url,
            baseline: captured.body,
            baselineStatus: captured.status,
            contentType: captured.contentType,
          });
          if (!ok || !d.success || !d.contract?.id) {
            throw new Error(d.error || "Baseline could not be saved.");
          }
          return {
            contract: d.contract,
            version: d.version || null,
            contractId: d.contract.id,
            id: d.contract.id,
            storage: "MongoDB Atlas",
          };
        }

        const latestLocal = safeContracts();
        const existingLocal = captured.localId
          ? latestLocal.find((contract) => contract.id === captured.localId)
          : null;
        const saved = buildLocalSavedContract({
          snapshot: captured,
          localId: captured.localId,
          savedAt: captured.savedAt,
          existingContract: existingLocal,
        });
        const baseList =
          latestLocal.length > 0 ? latestLocal : captured.fallbackContracts;
        const next = mergeContractRecord(baseList, saved);
        localStorage.setItem(CONTRACTS_KEY, JSON.stringify(next));
        return {
          contract: saved,
          contractId: null,
          id: saved.id,
          storage: "Local",
        };
      },
      onPersist: (persisted) => {
        setContracts((current) =>
          mergeContractRecord(current, persisted.contract),
        );
      },
      onUiSuccess: (persisted, captured) => {
        setUrlMatches([]);
        const versionMeta = extractBaselineVersionMeta(persisted.contract);
        const savedVersionNumber = persisted.version?.version ?? versionMeta.activeBaselineVersion;
        setLiveBaseline({
          name: captured.name,
          url: captured.url,
          capturedUrl: persisted.version?.capturedUrl || captured.url,
          contentType: persisted.version?.contentType ?? captured.contentType ?? null,
          method: persisted.contract?.method || "GET",
          description: persisted.contract?.description || "",
          lifecycleStatus: getEndpointLifecycleStatus(persisted.contract),
          body: captured.body,
          hasBaseline: true,
          activeBaselineVersionId: persisted.version?.id ?? versionMeta.activeBaselineVersionId,
          activeBaselineVersion: savedVersionNumber,
          baselineVersionCounter: versionMeta.baselineVersionCounter,
          status: captured.status,
          savedAt: persisted.version?.capturedAt || captured.savedAt,
          isJson: captured.isJson,
          isStructuredJson: captured.isStructuredJson,
          storage: persisted.storage,
          contractId: persisted.contractId,
          endpointId: persisted.id,
          id: persisted.id,
        });
        setComparison(null);
        setComparisonContext(null);
        if (captured.databaseMode === "Database Connected") {
          const versionTag = savedVersionNumber ? ` (v${savedVersionNumber})` : "";
          setBaselineFeedback(
            captured.isUpdate
              ? `Approved baseline${versionTag} for "${captured.name}" in MongoDB Atlas.`
              : `Saved initial baseline${versionTag} for "${captured.name}" in MongoDB Atlas.`,
          );
          if (versionHistoryOpen && persisted.contractId) {
            loadBaselineVersions(
              persisted.contractId,
              persisted.version?.id ?? versionMeta.activeBaselineVersionId,
            );
          } else if (typeof versionMeta.baselineVersionCounter === "number") {
            setBaselineVersionsTotal(null);
          }
        } else {
          setBaselineFeedback(
            captured.isUpdate
              ? `Baseline updated for "${captured.name}" in LocalStorage (Atlas unavailable).`
              : `Baseline saved for "${captured.name}" to LocalStorage (Atlas unavailable).`,
          );
        }
      },
      refreshContracts: isAtlasSave ? () => refreshContractsList() : undefined,
      onContractsRefreshed: (refreshedContracts) => {
        setContracts(refreshedContracts);
      },
      onRefreshError: (_err, captured) => {
        setLiveError(
          `Baseline saved for "${captured.name}", but the contract list could not be refreshed.`,
        );
      },
      onUiError: (error, captured) => {
        setBaselineFeedback("");
        setLiveError(
          error.message ||
            `Baseline could not be saved for "${captured.name}". Please retry.`,
        );
      },
    });
  };

  const compareWithBaseline = async () => {
    if (!liveBaseline?.isStructuredJson || !resp?.isStructuredJson) return;
    if (normalizeUrl(liveBaseline.url) !== normalizeUrl(resp.url)) {
      setLiveError(
        "Cannot compare: selected baseline belongs to a different URL than the response.",
      );
      return;
    }

    const capturedRules = Array.isArray(localRules)
      ? localRules.map((rule) =>
          rule && typeof rule === "object" ? { ...rule } : rule,
        )
      : null;
    const recordName = `Live API: ${resp.endpointName || endpointName.trim() || liveBaseline.name}`;
    const isAtlasEndpoint = Boolean(
      database === "Database Connected" &&
        liveBaseline.contractId &&
        !isLocalEndpointId(liveBaseline.contractId),
    );
    const snapshot = {
      contractId: liveBaseline.contractId || null,
      databaseMode: database,
      recordName,
      payload: {
        name: recordName,
        source: "Live API comparison",
        baseline: liveBaseline.body,
        latest: resp.parsed,
        validationRules: capturedRules || undefined,
        ...(isAtlasEndpoint
          ? {
              endpointId: liveBaseline.contractId,
              requestUrl: resp.url,
              httpStatus: resp.status ?? null,
              contentType: resp.contentType || null,
              responseTimeMs:
                typeof resp.elapsed === "number" ? resp.elapsed : null,
              responseSizeBytes:
                typeof resp.size === "number" ? resp.size : null,
              bodyKind: resp.bodyKind || "structured-json",
              responseId: resp.responseId ?? null,
            }
          : {}),
      },
      context: {
        baselineName: liveBaseline.name,
        baselineUrl: liveBaseline.url,
        responseUrl: resp.url,
        baselineSavedAt: liveBaseline.savedAt || null,
        baselineStatus: liveBaseline.status ?? null,
        responseStatus: resp.status ?? null,
      },
    };

    await runGuardedComparison({
      guard: comparisonGuard,
      snapshot,
      onComparingChange: (next) => {
        setComparing(next);
        if (next) setLiveError("");
      },
      execute: async (captured) => {
        if (captured.databaseMode === "Database Connected") {
          const { ok, data: d } = await createAtlasComparison(captured.payload);
          if (!ok || !d.success || !d.comparison?.result) {
            throw new Error(d.error || "Comparison failed.");
          }
          return { result: d.comparison.result, comparison: d.comparison };
        }
        const { ok, data: d } = await compareStateless(captured.payload);
        if (!ok || !d.success) {
          throw new Error(d.error || "Comparison failed.");
        }
        return { result: { changes: d.changes, summary: d.summary } };
      },
      onSuccess: (outcome, captured, isLatest) => {
        const backendResult = outcome.result;
        setComparison(backendResult);
        setComparisonContext(captured.context);

        if (captured.databaseMode === "Database Connected") {
          setHistory((items) => [outcome.comparison, ...items]);
          if (captured.contractId) {
            updateContractLastComparison(
              captured.contractId,
              backendResult,
            ).catch(() => {
              if (isLatest()) {
                setLiveError(
                  "Comparison saved, but contract metadata could not be updated.",
                );
              }
            });
          }
          return;
        }

        const record = {
          id: `live-${Date.now()}-${Math.random().toString(16).slice(2)}`,
          name: captured.recordName,
          baseline: captured.payload.baseline,
          latest: captured.payload.latest,
          result: backendResult,
          source: "Live API comparison",
          timestamp: new Date().toISOString(),
        };
        setStorage("localStorage fallback");
        setHistory((items) => [record, ...items].slice(0, 50));
        if (captured.contractId) {
          updateContractLastComparison(
            captured.contractId,
            backendResult,
          ).catch(() => {});
        }
      },
      onError: (err) => {
        setComparison(null);
        setComparisonContext(null);
        setLiveError(
          err instanceof TypeError
            ? "Backend server is unavailable. Start it with 'npm run dev' in the server directory."
            : err.message || "Comparison failed.",
        );
      },
    });
  };

  const loadContract = (c) => {
    if (!c) return;
    if (isEndpointArchived(c)) {
      setLiveError(
        `Endpoint "${c.name}" is archived. Restore it in the Endpoint Registry before using it in Live API.`,
      );
      return;
    }

    if (inFlightController.current) {
      inFlightController.current.abort();
      inFlightController.current = null;
    }
    ++liveRequestSequence.current;
    setLoading(false);

    const id = getEndpointId(c);
    const local = isLocalEndpointId(id);
    const baselineApproved = hasApprovedBaseline(c);
    const versionMeta = extractBaselineVersionMeta(c);

    resetVersionHistory();
    setLiveUrl(c.url);
    setEndpointName(c.name);
    setUrlMatches([]);
    setLiveBaseline({
      name: c.name,
      url: c.url,
      capturedUrl: c.url,
      contentType: null,
      method: getEndpointMethod(c),
      description: typeof c.description === "string" ? c.description : "",
      lifecycleStatus: getEndpointLifecycleStatus(c),
      body: baselineApproved ? c.baseline : null,
      hasBaseline: baselineApproved,
      activeBaselineVersionId: baselineApproved ? versionMeta.activeBaselineVersionId : null,
      activeBaselineVersion: baselineApproved ? versionMeta.activeBaselineVersion : null,
      baselineVersionCounter: versionMeta.baselineVersionCounter,
      status: baselineApproved ? getEndpointBaselineStatusCode(c) : null,
      savedAt: baselineApproved ? c.updatedAt || c.savedAt || null : null,
      id,
      endpointId: id,
      contractId: local ? null : id,
      storage: local
        ? "Local"
        : database === "Database Connected"
          ? "MongoDB Atlas"
          : "Local",
      isJson: baselineApproved && isStructuredJsonValue(c.baseline),
      isStructuredJson: baselineApproved && isStructuredJsonValue(c.baseline),
    });
    setResp(null);
    invalidateComparison();
    invalidateBaselineSaveUi();
    invalidateValidation();
    setComparison(null);
    setComparisonContext(null);
    setLiveError("");
    setBaselineFeedback("");
    loadValidationRulesFromContract(c);
  };

  useEffect(() => {
    if (!initialEndpointSelection?.nonce) return;
    if (consumedSelectionNonceRef.current === initialEndpointSelection.nonce) {
      return;
    }
    consumedSelectionNonceRef.current = initialEndpointSelection.nonce;
    const requestedId = initialEndpointSelection.id;
    const target =
      (requestedId &&
        contracts.find((item) => getEndpointId(item) === requestedId)) ||
      initialEndpointSelection.endpoint ||
      null;
    if (target) {
      queueMicrotask(() => {
        loadContract(target);
        onConsumeEndpointSelection?.();
      });
    } else {
      onConsumeEndpointSelection?.();
    }
  });

  const deleteContract = async (c) => {
    const id = getEndpointId(c);
    if (!id) return;
    if (database === "Database Connected" && !isLocalEndpointId(id)) {
      try {
        await deleteContractApi(id);
      } catch {
        setLiveError(
          "Could not delete the contract from Atlas. Please retry.",
        );
        return;
      }
    } else {
      const next = contracts.filter((x) => getEndpointId(x) !== id);
      localStorage.setItem(CONTRACTS_KEY, JSON.stringify(next));
    }

    setContracts((items) => items.filter((x) => getEndpointId(x) !== id));

    if (liveBaseline?.contractId === id || liveBaseline?.id === id) {
      invalidateComparison();
      invalidateBaselineSaveUi();
      invalidateValidation();
      resetVersionHistory();
      setLiveBaseline(null);
      setComparison(null);
      setComparisonContext(null);
      setLocalRules(null);
      setRulesSaved(false);
      setValidationResult(null);
      setValidationError("");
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
    if (!resp?.isStructuredJson) return;
    const snapshot = {
      contractId: sameSelectedUrl ? liveBaseline?.contractId || null : null,
      localId: sameSelectedUrl ? liveBaseline?.id || null : null,
      url: resp.url,
      responseId: resp.responseId ?? null,
      body: resp.parsed,
    };

    await runGuardedSchemaGeneration({
      guard: validationGuard,
      snapshot,
      onGeneratingChange: (next) => {
        setGeneratingSchema(next);
        if (next) setValidationError("");
      },
      execute: async (captured) => {
        const d = await generateSchemaApi(captured.body);
        if (!d.success) {
          throw new Error(d.error || "Schema generation failed.");
        }
        return d.rules;
      },
      onSuccess: (rules) => {
        setValidating(false);
        setLocalRules(cloneRules(rules));
        setValidationResult(null);
        setRulesSaved(false);
        setValidationError("");
      },
      onError: (err) => {
        setValidationError(
          err instanceof TypeError
            ? "Backend unavailable. Schema generation failed."
            : err.message || "Schema generation failed.",
        );
      },
    });
  };

  const runValidation = async () => {
    if (!resp?.isStructuredJson || !localRules) return;
    const isAtlasTarget = Boolean(
      database === "Database Connected" &&
        sameSelectedUrl &&
        liveBaseline?.contractId &&
        !isLocalEndpointId(liveBaseline.contractId),
    );
    const snapshot = {
      isAtlasTarget,
      contractId: isAtlasTarget ? liveBaseline.contractId : null,
      localId: sameSelectedUrl ? liveBaseline?.id || null : null,
      url: resp.url,
      httpStatus: resp.status ?? null,
      contentType: resp.contentType || null,
      responseTimeMs: typeof resp.elapsed === "number" ? resp.elapsed : null,
      responseSizeBytes: typeof resp.size === "number" ? resp.size : null,
      bodyKind: resp.bodyKind || "structured-json",
      responseId: resp.responseId ?? null,
      body: resp.parsed,
      rules: cloneRules(localRules),
    };

    await runGuardedValidation({
      guard: validationGuard,
      snapshot,
      onValidatingChange: (next) => {
        setValidating(next);
        if (next) {
          setValidationError("");
          setValidationResult(null);
        }
      },
      execute: async (captured) => {
        if (captured.isAtlasTarget && captured.contractId) {
          const { ok, data: d } = await validateEndpointResponseApi({
            contractId: captured.contractId,
            response: captured.body,
            rules: captured.rules,
            requestUrl: captured.url,
            httpStatus: captured.httpStatus,
            contentType: captured.contentType,
            responseTimeMs: captured.responseTimeMs,
            responseSizeBytes: captured.responseSizeBytes,
            bodyKind: captured.bodyKind,
            responseId: captured.responseId,
          });
          if (!ok || !d.success) {
            throw new Error(d.error || "Validation failed.");
          }
          return d;
        }
        const d = await validateResponseApi(captured.body, captured.rules);
        if (!d.success) {
          throw new Error(d.error || "Validation failed.");
        }
        return d;
      },
      onSuccess: (result) => {
        setValidationResult(result);
        setValidationError("");
      },
      onError: (err) => {
        setValidationResult(null);
        setValidationError(
          err instanceof TypeError
            ? "Backend unavailable. Could not validate."
            : err.message || "Validation failed.",
        );
      },
    });
  };

  const saveRulesToContract = async () => {
    if (!localRules || !sameSelectedUrl || !liveBaseline) return;
    const isAtlasTarget = Boolean(
      liveBaseline.contractId && database === "Database Connected",
    );
    const isLocalTarget = Boolean(
      !liveBaseline.contractId && liveBaseline.id?.startsWith("local-"),
    );
    if (!isAtlasTarget && !isLocalTarget) return;

    const snapshot = {
      storageKind: isAtlasTarget ? "atlas" : "local",
      contractId: isAtlasTarget ? liveBaseline.contractId : null,
      localId: isLocalTarget ? liveBaseline.id : null,
      url: liveBaseline.url,
      rules: cloneRules(localRules),
      fallbackContracts: contracts,
    };

    await runGuardedRuleSave({
      guard: validationGuard,
      snapshot,
      onSavingChange: (next) => {
        setSavingRules(next);
        if (next) setValidationError("");
      },
      persist: async (captured) => {
        if (captured.storageKind === "atlas") {
          const d = await saveContractRulesApi(
            captured.contractId,
            captured.rules,
          );
          if (!d.success) {
            throw new Error(d.error || "Rules could not be saved.");
          }
          return {
            targetId: captured.contractId,
            contract: d.contract?.id ? d.contract : null,
            rules: captured.rules,
          };
        }

        const latestLocal = safeContracts();
        const baseList = latestLocal.some((c) => c.id === captured.localId)
          ? latestLocal
          : captured.fallbackContracts;
        const saved = persistLocalContractRules({
          contracts: baseList,
          localId: captured.localId,
          rules: captured.rules,
        });
        return {
          targetId: captured.localId,
          contract: saved.contract,
          rules: captured.rules,
        };
      },
      onPersist: (persisted) => {
        setContracts((cs) =>
          cs.map((c) =>
            c.id === persisted.targetId
              ? persisted.contract || {
                  ...c,
                  validationRules: cloneRules(persisted.rules),
                }
              : c,
          ),
        );
      },
      onUiSuccess: () => {
        setRulesSaved(true);
        setValidationError("");
      },
      onUiError: (err) => {
        setRulesSaved(false);
        setValidationError(
          err instanceof TypeError
            ? "Backend unavailable. Rules could not be saved."
            : err.message || "Rules could not be saved.",
        );
      },
    });
  };

  const clearRules = () => {
    invalidateValidation();
    setLocalRules(null);
    setRulesSaved(false);
    setValidationResult(null);
    setValidationError("");
  };

  const updateRule = (index, field, value) => {
    invalidateComparison();
    invalidateValidation();
    setLocalRules((prev) =>
      prev.map((r, i) => (i === index ? { ...r, [field]: value } : r)),
    );
    setValidationResult(null);
    setValidationError("");
    setRulesSaved(false);
  };

  return {
    url,
    endpointName,
    urlMatches,
    setEndpointName,
    loading,
    resp,
    liveError,
    liveBaseline,
    comparison,
    comparisonContext,
    comparing,
    jsonCollapsed,
    setJsonCollapsed,
    headersOpen,
    setHeadersOpen,
    copied,
    saving,
    savingMode,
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
    generatingSchema,
    validationError,
    savingRules,
    rulesSaved,
    localRules,
    setLocalRules,
    clearRules,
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
    versionHistoryOpen,
    baselineVersions,
    baselineVersionsTotal,
    versionsLoading,
    versionsError,
    selectedVersionDetail,
    versionDetailLoading,
    versionDetailError,
    toggleVersionHistory,
    inspectBaselineVersion,
    closeVersionDetail,
  };
}
