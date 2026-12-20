import { API_URL } from "./apiClient";
import { parseApiResponse } from "./safeJsonResponse";

export async function createAtlasComparison(payload) {
  const response = await fetch(`${API_URL}/api/comparisons`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const { ok, data, status, statusText } = await parseApiResponse(response);
  return { ok, data, status, statusText };
}

export async function compareStateless(payload) {
  const response = await fetch(`${API_URL}/api/compare`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const { ok, data, status, statusText } = await parseApiResponse(response);
  return { ok, data, status, statusText };
}
