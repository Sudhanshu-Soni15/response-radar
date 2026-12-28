import { API_URL } from "../../services/apiClient";
import { parseApiResponse } from "../../services/safeJsonResponse";

export async function fetchContracts() {
  const response = await fetch(`${API_URL}/api/contracts`);
  const { ok, data } = await parseApiResponse(response);
  if (!ok) {
    throw new Error(data.error || "Could not load contracts");
  }
  return data;
}

export async function executeLiveRequest(url, signal) {
  const r = await fetch(`${API_URL}/api/live-request`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url }),
    signal,
  });
  const { ok, data, status, statusText } = await parseApiResponse(r);
  return { ok, data, status, statusText };
}

export async function registerEndpointApi({
  name,
  url,
  method = "GET",
  description = "",
}) {
  const r = await fetch(`${API_URL}/api/contracts`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, url, method, description }),
  });
  const { ok, data } = await parseApiResponse(r);
  if (!ok || !data.success || !data.contract?.id) {
    throw new Error(data.error || "Endpoint could not be registered.");
  }
  return data.contract;
}

export async function updateEndpointStatusApi(contractId, status) {
  const r = await fetch(`${API_URL}/api/contracts/${contractId}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status }),
  });
  const { ok, data } = await parseApiResponse(r);
  if (!ok || !data.success || !data.contract?.id) {
    throw new Error(data.error || "Endpoint status could not be updated.");
  }
  return data.contract;
}

export async function saveContractBaselineApi({
  contractId,
  name,
  url,
  baseline,
  baselineStatus,
  contentType = null,
}) {
  const method = contractId ? "PUT" : "POST";
  const endpoint = contractId
    ? `${API_URL}/api/contracts/${contractId}`
    : `${API_URL}/api/contracts`;
  const payload = contractId
    ? { baseline, baselineStatus, capturedUrl: url, contentType }
    : { name, url, baseline, baselineStatus, contentType };
  const r = await fetch(endpoint, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const { ok, data, status, statusText } = await parseApiResponse(r);
  return { ok, data, status, statusText };
}

export async function approveBaselineVersionApi({
  contractId,
  body,
  capturedUrl,
  httpStatus = null,
  contentType = null,
}) {
  const r = await fetch(`${API_URL}/api/contracts/${contractId}/baselines`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ body, capturedUrl, httpStatus, contentType }),
  });
  const { ok, data, status, statusText } = await parseApiResponse(r);
  return { ok, data, status, statusText };
}

export async function fetchBaselineVersionsApi(contractId) {
  const r = await fetch(`${API_URL}/api/contracts/${contractId}/baselines`);
  const { ok, data, status, statusText } = await parseApiResponse(r);
  if (!ok || !data.success) {
    throw new Error(data.error || "Baseline version history could not be loaded.");
  }
  return { ok, data, status, statusText };
}

export async function fetchBaselineVersionDetailApi(contractId, versionId) {
  const r = await fetch(
    `${API_URL}/api/contracts/${contractId}/baselines/${versionId}`,
  );
  const { ok, data, status, statusText } = await parseApiResponse(r);
  if (!ok || !data.success || !data.version) {
    throw new Error(data.error || "Baseline version snapshot could not be loaded.");
  }
  return { ok, data, status, statusText };
}

export async function refreshContractsList() {
  const listResponse = await fetch(`${API_URL}/api/contracts`);
  const { ok, data: listData } = await parseApiResponse(listResponse);
  if (!ok || !listData.success || !Array.isArray(listData.contracts)) {
    throw new Error(listData.error || "Contract list refresh failed");
  }
  return listData.contracts;
}

export function updateContractLastComparison(contractId, lastComparisonResult) {
  return fetch(`${API_URL}/api/contracts/${contractId}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ lastComparisonResult }),
  });
}

export async function deleteContractApi(contractId) {
  const response = await fetch(`${API_URL}/api/contracts/${contractId}`, {
    method: "DELETE",
  });
  const { ok, data } = await parseApiResponse(response);
  if (!ok) {
    throw new Error(data.error || "Atlas deletion failed");
  }
}

export async function generateSchemaApi(sample) {
  const r = await fetch(`${API_URL}/api/generate-schema`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sample }),
  });
  const { data } = await parseApiResponse(r);
  return data;
}

export async function validateResponseApi(response, rules) {
  const r = await fetch(`${API_URL}/api/validate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ response, rules }),
  });
  const { data } = await parseApiResponse(r);
  return data;
}

export async function validateEndpointResponseApi({
  contractId,
  response,
  rules,
  requestUrl,
  httpStatus = null,
  contentType = null,
  responseTimeMs = null,
  responseSizeBytes = null,
  bodyKind = "structured-json",
  responseId = null,
}) {
  const body = {
    response,
    rules,
    requestUrl,
    httpStatus,
    contentType,
    responseTimeMs,
    responseSizeBytes,
    bodyKind,
    responseId,
  };
  const r = await fetch(`${API_URL}/api/contracts/${contractId}/validate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const { ok, data } = await parseApiResponse(r);
  return { ok, data };
}

export async function saveContractRulesApi(contractId, validationRules) {
  const r = await fetch(`${API_URL}/api/contracts/${contractId}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ validationRules }),
  });
  const { data } = await parseApiResponse(r);
  return data;
}
