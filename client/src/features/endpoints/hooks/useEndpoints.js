import { useCallback, useEffect, useState } from "react";
import { CONTRACTS_KEY, safeContracts } from "../../../utils/constants";
import {
  buildLocalRegisteredEndpoint,
  getEndpointId,
  isLocalEndpointId,
  updateLocalContractStatus,
} from "../../../utils/endpointRegistry";
import {
  fetchContracts,
  registerEndpointApi,
  updateEndpointStatusApi,
} from "../../live-api/api";

export function useEndpoints(database) {
  const dbConnected = database === "Database Connected";
  const [localEndpoints, setLocalEndpoints] = useState(safeContracts);
  const [atlasEndpoints, setAtlasEndpoints] = useState([]);
  const [loadedForDb, setLoadedForDb] = useState("");
  const [atlasError, setAtlasError] = useState("");
  const [localError, setLocalError] = useState("");
  const [feedback, setFeedback] = useState(null);
  const [saving, setSaving] = useState(false);
  const [updatingId, setUpdatingId] = useState(null);

  const endpoints = dbConnected ? atlasEndpoints : localEndpoints;
  const error = dbConnected ? atlasError : localError;
  const setError = dbConnected ? setAtlasError : setLocalError;
  const loading = dbConnected && loadedForDb !== database && !atlasError;

  const refresh = useCallback(async () => {
    if (!dbConnected) {
      setLocalEndpoints(safeContracts());
      setLocalError("");
      return;
    }
    setAtlasError("");
    setLoadedForDb("");
    try {
      const data = await fetchContracts();
      if (!data.success || !Array.isArray(data.contracts)) {
        throw new Error(data.error || "Registered endpoints could not be loaded.");
      }
      setAtlasEndpoints(data.contracts);
      setLoadedForDb(database);
    } catch (err) {
      setAtlasError(err?.message || "Registered endpoints could not be loaded from Atlas.");
      setLoadedForDb(database);
    }
  }, [database, dbConnected]);

  useEffect(() => {
    if (!dbConnected) return;
    let cancelled = false;
    fetchContracts()
      .then((data) => {
        if (cancelled) return;
        setAtlasError("");
        if (data.success && Array.isArray(data.contracts)) {
          setAtlasEndpoints(data.contracts);
        }
        setLoadedForDb(database);
      })
      .catch((err) => {
        if (cancelled) return;
        setAtlasError(err?.message || "Registered endpoints could not be loaded from Atlas.");
        setLoadedForDb(database);
      });
    return () => {
      cancelled = true;
    };
  }, [database, dbConnected]);

  const registerEndpoint = async ({ name, url, description = "" }) => {
    const trimmedName = String(name || "").trim();
    const trimmedUrl = String(url || "").trim();
    const trimmedDescription = String(description || "").trim();
    if (!trimmedName) {
      throw new Error("Endpoint name is required.");
    }
    if (!trimmedUrl) {
      throw new Error("Endpoint URL is required.");
    }
    let parsedUrl;
    try {
      parsedUrl = new URL(trimmedUrl);
    } catch {
      throw new Error("Enter a valid http:// or https:// URL.");
    }
    if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
      throw new Error("Only http:// and https:// endpoint URLs are supported.");
    }
    if (trimmedDescription.length > 500) {
      throw new Error("Description must be 500 characters or fewer.");
    }

    setSaving(true);
    setError("");
    setFeedback(null);
    try {
      let created;
      if (dbConnected) {
        created = await registerEndpointApi({
          name: trimmedName,
          url: trimmedUrl,
          method: "GET",
          description: trimmedDescription,
        });
        setAtlasEndpoints((current) => [
          created,
          ...current.filter((item) => getEndpointId(item) !== getEndpointId(created)),
        ]);
      } else {
        created = buildLocalRegisteredEndpoint({
          name: trimmedName,
          url: trimmedUrl,
          method: "GET",
          description: trimmedDescription,
        });
        const existing = safeContracts();
        const next = [created, ...existing];
        localStorage.setItem(CONTRACTS_KEY, JSON.stringify(next));
        setLocalEndpoints(next);
      }
      setFeedback({
        message: dbConnected
          ? `Registered "${created.name}" in MongoDB Atlas (no baseline captured yet).`
          : `Registered "${created.name}" in LocalStorage (Atlas unavailable).`,
        endpoint: created,
      });
      return created;
    } finally {
      setSaving(false);
    }
  };

  const setEndpointStatus = async (endpoint, nextStatus) => {
    const id = getEndpointId(endpoint);
    if (!id) return null;
    if (nextStatus !== "active" && nextStatus !== "archived") return null;

    setUpdatingId(id);
    setError("");
    setFeedback(null);
    try {
      const isLocal = isLocalEndpointId(id);
      if (!isLocal && !dbConnected) {
        throw new Error(
          "Atlas is unavailable. Connect to MongoDB Atlas to change this endpoint's status.",
        );
      }

      let updated;
      if (isLocal) {
        const latestLocal = safeContracts();
        const baseList = latestLocal.some((item) => getEndpointId(item) === id)
          ? latestLocal
          : localEndpoints;
        const result = updateLocalContractStatus(baseList, id, nextStatus);
        localStorage.setItem(CONTRACTS_KEY, JSON.stringify(result.contracts));
        updated = result.contract;
        setLocalEndpoints(result.contracts);
      } else {
        updated = await updateEndpointStatusApi(id, nextStatus);
        setAtlasEndpoints((current) =>
          current.map((item) => (getEndpointId(item) === id ? updated : item)),
        );
      }

      setFeedback({
        message:
          nextStatus === "archived"
            ? `Archived "${updated.name}". Historical runs and baselines remain preserved.`
            : `Restored "${updated.name}" to active status.`,
        endpoint: nextStatus === "active" ? updated : null,
      });
      return updated;
    } catch (err) {
      setError(err?.message || "Endpoint status could not be updated.");
      throw err;
    } finally {
      setUpdatingId(null);
    }
  };

  return {
    dbConnected,
    endpoints,
    loading,
    error,
    setError,
    feedback,
    setFeedback,
    saving,
    updatingId,
    refresh,
    registerEndpoint,
    setEndpointStatus,
  };
}
