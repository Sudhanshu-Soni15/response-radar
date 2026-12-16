export const HISTORY_KEY = "responseradar.comparisons.v1";
export const CONTRACTS_KEY = "responseradar.contracts.v1";
export const SUITES_KEY = "responseradar.suites.v1";

export const baselineDemo = {
  user: {
    id: 42,
    name: "Aarav Sharma",
    email: "aarav@acme.dev",
    profile: { plan: "pro", price: 25 },
  },
  projects: [{ id: "prj_1", name: "ResponseRadar", active: true }],
  meta: { version: "2024-10" },
};

export const latestDemo = {
  user: {
    id: 42,
    name: "Aarav Sharma",
    profile: { plan: "pro", price: "25", region: "ap-south-1" },
  },
  projects: [
    {
      id: "prj_1",
      name: "ResponseRadar",
      active: true,
      lastDeployedAt: "2026-10-12T12:00:00Z",
    },
  ],
  meta: { version: "2024-10" },
  requestId: "req_demo_9af2",
};

export function safeHistory() {
  try {
    const saved = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
    return Array.isArray(saved)
      ? saved.filter(
          (item) => item?.baseline && item?.latest && item?.result?.summary,
        )
      : [];
  } catch {
    return [];
  }
}

export function safeContracts() {
  try {
    const saved = JSON.parse(localStorage.getItem(CONTRACTS_KEY) || "[]");
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

export function safeSuites() {
  try {
    const saved = JSON.parse(localStorage.getItem(SUITES_KEY) || "[]");
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}
