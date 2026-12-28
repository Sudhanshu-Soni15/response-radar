import assert from "node:assert/strict";
import test from "node:test";
import {
  buildDuplicateCounts,
  buildLocalRegisteredEndpoint,
  filterEndpoints,
  findEndpointsByUrl,
  generateLocalEndpointId,
  getEndpointBaselineStatusCode,
  getEndpointId,
  getEndpointLifecycleStatus,
  hasApprovedBaseline,
  isDuplicateEndpoint,
  isEndpointArchived,
  isLocalEndpointId,
  resolveUrlEditSelection,
  updateLocalContractStatus,
} from "./endpointRegistry.js";
import { buildLocalSavedContract } from "../features/live-api/hooks/baselineSaveGuard.js";

test("1 & 2. Explicit endpoint selection by ID distinguishes duplicate URLs", () => {
  const c1 = {
    id: "id-tenant-a",
    endpointId: "id-tenant-a",
    name: "Users — Tenant A",
    url: "https://api.example.com/users",
    method: "GET",
    status: "active",
    baseline: { tenant: "a" },
  };
  const c2 = {
    id: "id-tenant-b",
    endpointId: "id-tenant-b",
    name: "Users — Tenant B",
    url: "https://API.EXAMPLE.COM/users#frag",
    method: "GET",
    status: "active",
    baseline: null,
  };
  const counts = buildDuplicateCounts([c1, c2]);
  assert.equal(isDuplicateEndpoint(c1, counts), true);
  assert.equal(isDuplicateEndpoint(c2, counts), true);
  const matches = findEndpointsByUrl([c1, c2], "https://api.example.com/users");
  assert.deepEqual(matches.map(getEndpointId), ["id-tenant-a", "id-tenant-b"]);
  assert.notEqual(getEndpointId(c1), getEndpointId(c2));
});

test("3, 4 & 5. Editing a URL never auto-selects a contract and always clears prior endpoint association", () => {
  const c1 = {
    id: "ep-1",
    name: "Users A",
    url: "https://api.example.com/users",
    status: "active",
    baseline: { id: 1 },
  };
  const c2 = {
    id: "ep-2",
    name: "Users B",
    url: "https://api.example.com/users",
    status: "active",
    baseline: { id: 2 },
  };
  const cArchived = {
    id: "ep-3",
    name: "Users Archived",
    url: "https://api.example.com/users",
    status: "archived",
    baseline: { id: 3 },
  };

  // Duplicate URL returns all active matches without auto-selecting the first one
  const dupEdit = resolveUrlEditSelection({
    contracts: [c1, c2, cArchived],
    newUrl: "https://api.example.com/users",
  });
  assert.equal(dupEdit.selectedBaseline, null);
  assert.equal(dupEdit.clearEndpointAssociation, true);
  assert.deepEqual(dupEdit.matchingEndpoints.map(getEndpointId), ["ep-1", "ep-2"]);

  // Single match still requires explicit selection (never silent first-match)
  const singleEdit = resolveUrlEditSelection({
    contracts: [c1],
    newUrl: "https://api.example.com/users",
  });
  assert.equal(singleEdit.selectedBaseline, null);
  assert.equal(singleEdit.clearEndpointAssociation, true);
  assert.equal(singleEdit.matchingEndpoints.length, 1);

  // Unsaved URL yields zero matches and clears association
  const unsavedEdit = resolveUrlEditSelection({
    contracts: [c1, c2],
    newUrl: "https://api.example.com/other",
  });
  assert.equal(unsavedEdit.selectedBaseline, null);
  assert.equal(unsavedEdit.clearEndpointAssociation, true);
  assert.deepEqual(unsavedEdit.matchingEndpoints, []);
});

test("6. Local endpoint ID generation is collision-resistant with UUID and fallback paths", () => {
  const uuidId = generateLocalEndpointId(() => "11111111-2222-4333-8444-555555555555");
  assert.equal(uuidId, "local-11111111-2222-4333-8444-555555555555");
  assert.equal(isLocalEndpointId(uuidId), true);
  assert.equal(isLocalEndpointId("67f1234567890abcdef12345"), false);

  // Force fallback path even if crypto.randomUUID exists and Date.now is constant
  const originalNow = Date.now;
  Date.now = () => 1700000000000;
  try {
    const generated = new Set();
    for (let i = 0; i < 1000; i += 1) {
      const id = generateLocalEndpointId(() => {
        throw new Error("unavailable");
      });
      assert.equal(isLocalEndpointId(id), true);
      generated.add(id);
    }
    assert.equal(generated.size, 1000);
  } finally {
    Date.now = originalNow;
  }
});

test("7. Active/archived filtering respects showArchived, search, and legacy numeric HTTP status", () => {
  const active = {
    id: "ep-a",
    name: "Orders API",
    url: "https://api.example.com/orders",
    description: "Primary orders",
    status: "active",
  };
  const legacyLocal = {
    id: "local-legacy",
    name: "Legacy Local",
    url: "https://api.example.com/legacy",
    status: 200,
    baseline: { ok: true },
  };
  const archived = {
    id: "ep-arch",
    name: "Old Orders",
    url: "https://api.example.com/v1/orders",
    description: "Deprecated",
    status: "archived",
  };

  const list = [active, legacyLocal, archived];
  assert.equal(getEndpointLifecycleStatus(legacyLocal), "active");
  assert.equal(getEndpointBaselineStatusCode(legacyLocal), 200);
  assert.equal(isEndpointArchived(archived), true);

  assert.deepEqual(
    filterEndpoints(list, { showArchived: false }).map(getEndpointId),
    ["ep-a", "local-legacy"],
  );
  assert.deepEqual(
    filterEndpoints(list, { showArchived: true }).map(getEndpointId),
    ["ep-a", "local-legacy", "ep-arch"],
  );
  assert.deepEqual(
    filterEndpoints(list, { search: "ep-arch", showArchived: true }).map(getEndpointId),
    ["ep-arch"],
  );
  assert.deepEqual(
    filterEndpoints(list, { search: "orders", showArchived: false }).map(getEndpointId),
    ["ep-a"],
  );
});

test("8. Baseline-free local endpoint registration preserves original URL and metadata", () => {
  const created = buildLocalRegisteredEndpoint({
    name: "Draft Users",
    url: "https://API.example.com/users/?page=1#section",
    description: "Pending first capture",
    now: "2026-12-28T07:00:00.000Z",
    randomUUIDFn: () => "abcd-1234",
  });

  assert.equal(created.id, "local-abcd-1234");
  assert.equal(created.endpointId, created.id);
  assert.equal(created.method, "GET");
  assert.equal(created.url, "https://API.example.com/users/?page=1#section");
  assert.equal(created.normalizedUrl, "https://api.example.com/users/?page=1");
  assert.equal(created.status, "active");
  assert.equal(created.hasBaseline, false);
  assert.equal(hasApprovedBaseline(created), false);
  assert.equal(created.baseline, null);
  assert.equal(created.baselineStatus, null);
  assert.equal(created.validationRules, null);
});

test("9. LocalStorage status updates and baseline saves preserve legacy records, baselines, and rules", () => {
  const legacy = {
    id: "local-legacy-1",
    name: "Legacy",
    url: "https://api.example.com/legacy",
    status: 200,
    baseline: { ok: true },
    validationRules: [{ path: "ok", type: "boolean", required: true }],
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
  };
  const draft = buildLocalRegisteredEndpoint({
    name: "Draft",
    url: "https://api.example.com/draft",
    description: "First capture pending",
    now: "2026-12-02T00:00:00.000Z",
    randomUUIDFn: () => "draft-1",
  });

  // Archiving legacy record preserves numeric HTTP status and stores registryStatus
  const archivedRes = updateLocalContractStatus([legacy, draft], "local-legacy-1", "archived", "2026-12-03T00:00:00.000Z");
  assert.equal(isEndpointArchived(archivedRes.contract), true);
  assert.equal(archivedRes.contract.status, 200);
  assert.equal(archivedRes.contract.baselineStatus, 200);
  assert.equal(archivedRes.contract.registryStatus, "archived");
  assert.deepEqual(archivedRes.contract.baseline, { ok: true });
  assert.deepEqual(archivedRes.contract.validationRules, legacy.validationRules);
  assert.equal(archivedRes.contracts[1].id, draft.id);

  // Restoring returns it to active
  const restoredRes = updateLocalContractStatus(archivedRes.contracts, "local-legacy-1", "active", "2026-12-04T00:00:00.000Z");
  assert.equal(isEndpointArchived(restoredRes.contract), false);
  assert.equal(restoredRes.contract.registryStatus, "active");

  // Capturing first baseline on a local registered endpoint preserves endpoint ID, description, and rules
  const draftWithRules = {
    ...draft,
    validationRules: [{ path: "id", type: "number", required: true }],
  };
  const saved = buildLocalSavedContract({
    snapshot: {
      name: draftWithRules.name,
      url: draftWithRules.url,
      body: { id: 1 },
      status: 201,
      isJson: true,
    },
    localId: draftWithRules.id,
    savedAt: "2026-12-05T00:00:00.000Z",
    existingContract: draftWithRules,
  });
  assert.equal(saved.id, draft.id);
  assert.equal(saved.endpointId, draft.id);
  assert.equal(saved.status, "active");
  assert.equal(saved.baselineStatus, 201);
  assert.equal(saved.hasBaseline, true);
  assert.equal(saved.description, "First capture pending");
  assert.equal(saved.createdAt, "2026-12-02T00:00:00.000Z");
  assert.deepEqual(saved.validationRules, draftWithRules.validationRules);
});
