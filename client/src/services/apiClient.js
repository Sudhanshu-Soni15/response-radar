export const API_URL = "http://localhost:5000";

export async function fetchHealth() {
  const response = await fetch(`${API_URL}/api/health`);
  const data = await response.json();
  if (!response.ok) throw new Error();
  return data;
}

export async function fetchSavedComparisons() {
  const response = await fetch(`${API_URL}/api/comparisons`);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data.comparisons;
}
