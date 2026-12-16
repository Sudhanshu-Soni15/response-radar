import { API_URL } from "../../services/apiClient";

export async function fetchSuites() {
  const r = await fetch(`${API_URL}/api/suites`);
  return r.json();
}

export async function fetchContractsList() {
  const r = await fetch(`${API_URL}/api/contracts`);
  return r.json();
}

export async function fetchSuiteRuns(suiteId) {
  const r = await fetch(`${API_URL}/api/suites/${suiteId}/runs`);
  const d = await r.json();
  return { ok: r.ok, data: d };
}

export async function saveSuiteApi(editSuiteId, payload) {
  const url = editSuiteId
    ? `${API_URL}/api/suites/${editSuiteId}`
    : `${API_URL}/api/suites`;
  const r = await fetch(url, {
    method: editSuiteId ? "PUT" : "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return r.json();
}

export async function deleteSuiteApi(suiteId) {
  const r = await fetch(`${API_URL}/api/suites/${suiteId}`, {
    method: "DELETE",
  });
  return r.json();
}

export async function runSuiteApi(suiteId) {
  const r = await fetch(`${API_URL}/api/suites/${suiteId}/run`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
  return r.json();
}
