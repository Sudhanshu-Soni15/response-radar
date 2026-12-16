import { API_URL } from "../../services/apiClient";

export async function fetchContracts() {
  const response = await fetch(`${API_URL}/api/contracts`);
  const data = await response.json();
  if (!response.ok) {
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
  const d = await r.json();
  return { ok: r.ok, data: d };
}

export async function saveContractBaselineApi({
  contractId,
  name,
  url,
  baseline,
  baselineStatus,
}) {
  const method = contractId ? "PUT" : "POST";
  const endpoint = contractId
    ? `${API_URL}/api/contracts/${contractId}`
    : `${API_URL}/api/contracts`;
  const r = await fetch(endpoint, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name,
      url,
      baseline,
      baselineStatus,
    }),
  });
  const d = await r.json();
  return { ok: r.ok, data: d };
}

export async function refreshContractsList() {
  const listResponse = await fetch(`${API_URL}/api/contracts`);
  const listData = await listResponse.json();
  if (
    !listResponse.ok ||
    !listData.success ||
    !Array.isArray(listData.contracts)
  ) {
    throw new Error("Contract list refresh failed");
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
  if (!response.ok) {
    throw new Error("Atlas deletion failed");
  }
}

export async function generateSchemaApi(sample) {
  const r = await fetch(`${API_URL}/api/generate-schema`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sample }),
  });
  return r.json();
}

export async function validateResponseApi(response, rules) {
  const r = await fetch(`${API_URL}/api/validate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ response, rules }),
  });
  return r.json();
}

export async function saveContractRulesApi(contractId, validationRules) {
  const r = await fetch(`${API_URL}/api/contracts/${contractId}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ validationRules }),
  });
  return r.json();
}
