import { API_URL } from "../../services/apiClient";
import { parseApiResponse } from "../../services/safeJsonResponse";
import {
  buildCheckRunQueryString,
  normalizeCheckRunPageResponse,
} from "./checkRuns";

export async function fetchCheckRunsApi({
  source = "",
  outcome = "",
  endpointId = "",
  page = 1,
  limit = 15,
} = {}) {
  const qs = buildCheckRunQueryString({ source, outcome, endpointId, page, limit });
  const response = await fetch(`${API_URL}/api/check-runs?${qs}`);
  const { ok, data } = await parseApiResponse(response);
  if (!ok || !data?.success) {
    throw new Error(data?.error || "Check runs could not be loaded.");
  }
  return normalizeCheckRunPageResponse(data, page, limit);
}

export async function fetchCheckRunDetailApi(checkRunId) {
  const response = await fetch(`${API_URL}/api/check-runs/${checkRunId}`);
  const { ok, data } = await parseApiResponse(response);
  if (!ok || !data?.success || !data.checkRun) {
    throw new Error(data?.error || "Check run details could not be loaded.");
  }
  return data.checkRun;
}
