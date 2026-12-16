import { API_URL } from "../../services/apiClient";

export async function performanceJson(url) {
  const response = await fetch(url);
  let data;
  try {
    data = await response.json();
  } catch {
    throw Object.assign(
      new Error("The performance API returned an unreadable response."),
      { status: response.status },
    );
  }
  if (!response.ok || !data?.success) {
    throw Object.assign(
      new Error(data?.error || "Performance data could not be loaded."),
      { status: response.status },
    );
  }
  return data;
}

export function fetchPerformanceBundle({
  contractId,
  suiteId,
  slowThresholdMs,
  regressionPercent,
}) {
  const params = new URLSearchParams({ limit: "500" });
  if (contractId) params.set("contractId", contractId);
  if (suiteId) params.set("suiteId", suiteId);
  const analyticsParams = new URLSearchParams(params);
  analyticsParams.set("slowThresholdMs", String(slowThresholdMs));
  analyticsParams.set("regressionPercent", String(regressionPercent));

  return Promise.all([
    performanceJson(`${API_URL}/api/performance/history?${params}`),
    performanceJson(`${API_URL}/api/performance/analytics?${analyticsParams}`),
    performanceJson(`${API_URL}/api/contracts`),
    performanceJson(`${API_URL}/api/suites`),
  ]);
}
