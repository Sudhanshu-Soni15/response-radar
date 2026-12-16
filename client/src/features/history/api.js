import { API_URL } from "../../services/apiClient";

export async function clearAtlasComparisons() {
  const response = await fetch(`${API_URL}/api/comparisons`, {
    method: "DELETE",
  });
  if (!response.ok) throw new Error();
}
