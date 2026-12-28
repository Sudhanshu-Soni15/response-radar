import assert from "node:assert/strict";
import test from "node:test";
import mongoose from "mongoose";
import { createBaselineVersion, clearActiveBaseline } from "./baseline-service.js";
import { BaselineVersion } from "./db.js";
import { createApp } from "./server.js";
import { runSuite } from "./suite-runner.js";
import { planBaselineMigration, runBaselineMigration } from "./scripts/migrate-baselines.js";

function makeObjectId() {
  return new mongoose.Types.ObjectId().toHexString();
}

function applyMongoUpdate(doc, update) {
  const next = { ...doc };
  for (const [key, value] of Object.entries(update)) {
    if (key === "$inc") {
      for (const [f, delta] of Object.entries(value)) {
        next[f] = (typeof next[f] === "number" ? next[f] : 0) + delta;
      }
    } else if (key === "$set") {
      Object.assign(next, value);
    } else if (key === "$max") {
      for (const [f, maxVal] of Object.entries(value)) {
        next[f] = Math.max(typeof next[f] === "number" ? next[f] : -Infinity, maxVal);
      }
    } else {
      next[key] = value;
    }
  }
  next.updatedAt = new Date();
  return next;
}

function matchesFilter(doc, filter) {
  return Object.entries(filter).every(([k, v]) => {
    if (v === null) return doc[k] === null || doc[k] === undefined;
    return String(doc[k]) === String(v);
  });
}

function makeStores({ contracts = [], versions = [] } = {}) {
  const contractStore = [...contracts];
  const versionStore = [...versions];

  const contractModel = {
    store: contractStore,
    find(query = {}) {
      const matched = contractStore.filter((c) => matchesFilter(c, query));
      return {
        sort() { return this; },
        async lean() { return [...matched]; },
      };
    },
    async create(data) {
      const now = new Date();
      const doc = { _id: makeObjectId(), ...data, createdAt: now, updatedAt: now };
      contractStore.push(doc);
      return doc;
    },
    findById(id) {
      const doc = contractStore.find((c) => String(c._id) === String(id)) || null;
      return { async lean() { return doc; } };
    },
    findOneAndUpdate(filter, update) {
      const idx = contractStore.findIndex((c) => matchesFilter(c, filter));
      if (idx === -1) return { async lean() { return null; } };
      contractStore[idx] = applyMongoUpdate(contractStore[idx], update);
      return { async lean() { return contractStore[idx]; } };
    },
    findByIdAndUpdate(id, update) {
      const idx = contractStore.findIndex((c) => String(c._id) === String(id));
      if (idx === -1) return { async lean() { return null; } };
      contractStore[idx] = applyMongoUpdate(contractStore[idx], update);
      return { async lean() { return contractStore[idx]; } };
    },
  };

  const baselineVersionModel = {
    store: versionStore,
    async create(data) {
      const dup = versionStore.some(
        (v) => String(v.endpointId) === String(data.endpointId) && v.version === data.version,
      );
      if (dup) {
        const err = new Error(`Duplicate key { endpointId: ${data.endpointId}, version: ${data.version} }`);
        err.code = 11000;
        throw err;
      }
      const doc = {
        _id: makeObjectId(),
        ...data,
        body: structuredClone(data.body),
        createdAt: new Date(),
      };
      versionStore.push(doc);
      return doc;
    },
    find(query = {}) {
      const matched = versionStore.filter(
        (v) => !query.endpointId || String(v.endpointId) === String(query.endpointId),
      );
      return {
        sort() {
          return {
            async lean() { return [...matched].sort((a, b) => b.version - a.version); },
          };
        },
        async lean() { return [...matched]; },
      };
    },
    findOne(query = {}) {
      const doc = versionStore.find((v) => matchesFilter(v, query)) || null;
      return { async lean() { return doc; } };
    },
  };

  return { contractModel, baselineVersionModel, contractStore, versionStore };
}

async function withServer(seed, run) {
  const stores = makeStores(seed);
  const app = createApp({
    contractModel: stores.contractModel,
    baselineVersionModel: stores.baselineVersionModel,
    databaseConnected: () => true,
  });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  try {
    await run(`http://127.0.0.1:${server.address().port}`, stores);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test("1-6. Sequential approvals create immutable v1/v2, preserve Contract ID, and record capturedUrl/contentType", async () => {
  await withServer({}, async (base, { versionStore }) => {
    const reg = await fetch(`${base}/api/contracts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Users",
        url: "https://api.example.com/users",
        description: "Primary users endpoint",
      }),
    });
    assert.equal(reg.status, 201);
    const endpoint = (await reg.json()).contract;
    assert.equal(endpoint.hasBaseline, false);
    assert.equal(endpoint.activeBaselineVersion, null);
    assert.equal(endpoint.baselineVersionCounter, 0);

    // First approval → v1
    const v1Res = await fetch(`${base}/api/contracts/${endpoint.id}/baselines`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        body: { id: 1, name: "Ada" },
        capturedUrl: "https://api.example.com/users",
        httpStatus: 200,
        contentType: "application/json; charset=utf-8",
      }),
    });
    assert.equal(v1Res.status, 201);
    const v1Data = await v1Res.json();
    assert.equal(v1Data.version.version, 1);
    assert.equal(v1Data.version.active, true);
    assert.equal(v1Data.version.capturedUrl, "https://api.example.com/users");
    assert.equal(v1Data.version.contentType, "application/json; charset=utf-8");
    assert.equal(v1Data.version.captureSource, "manual");
    assert.equal(v1Data.contract.id, endpoint.id);
    assert.equal(v1Data.contract.activeBaselineVersion, 1);
    assert.equal(v1Data.contract.activeBaselineVersionId, v1Data.version.id);
    assert.deepEqual(v1Data.contract.baseline, { id: 1, name: "Ada" });

    // Second approval → v2 (v1 remains immutable & superseded)
    const v2Res = await fetch(`${base}/api/contracts/${endpoint.id}/baselines`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        body: { id: 1, name: "Ada", email: "ada@example.com" },
        capturedUrl: "https://API.EXAMPLE.COM/users#frag",
        httpStatus: 200,
        contentType: "application/json",
      }),
    });
    assert.equal(v2Res.status, 201);
    const v2Data = await v2Res.json();
    assert.equal(v2Data.version.version, 2);
    assert.equal(v2Data.version.active, true);
    assert.equal(v2Data.contract.id, endpoint.id);
    assert.equal(v2Data.contract.activeBaselineVersion, 2);
    assert.equal(v2Data.contract.activeBaselineVersionId, v2Data.version.id);
    assert.equal(v2Data.contract.description, "Primary users endpoint");

    // History lists descending with exactly one active version
    const listRes = await fetch(`${base}/api/contracts/${endpoint.id}/baselines`);
    assert.equal(listRes.status, 200);
    const listData = await listRes.json();
    assert.equal(listData.total, 2);
    assert.deepEqual(listData.versions.map((v) => v.version), [2, 1]);
    assert.equal(listData.versions[0].active, true);
    assert.equal(listData.versions[1].active, false);

    // v1 snapshot body is unchanged
    const v1DetailRes = await fetch(`${base}/api/contracts/${endpoint.id}/baselines/${v1Data.version.id}`);
    assert.equal(v1DetailRes.status, 200);
    const v1Detail = (await v1DetailRes.json()).version;
    assert.deepEqual(v1Detail.body, { id: 1, name: "Ada" });
    assert.equal(v1Detail.active, false);
    assert.equal(versionStore.length, 2);

    // No mutation routes exist for BaselineVersion
    const putVer = await fetch(`${base}/api/contracts/${endpoint.id}/baselines/${v1Data.version.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ body: {} }) });
    const delVer = await fetch(`${base}/api/contracts/${endpoint.id}/baselines/${v1Data.version.id}`, { method: "DELETE" });
    assert.equal(putVer.status, 404);
    assert.equal(delVer.status, 404);
  });
});

test("7 & 8. Wrong capturedUrl is rejected and versions cannot be read across endpoints", async () => {
  await withServer({}, async (base) => {
    const a = (await (await fetch(`${base}/api/contracts`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "A", url: "https://api.example.com/a" }),
    })).json()).contract;
    const b = (await (await fetch(`${base}/api/contracts`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "B", url: "https://api.example.com/b" }),
    })).json()).contract;

    const wrongUrl = await fetch(`${base}/api/contracts/${a.id}/baselines`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body: { x: 1 }, capturedUrl: "https://api.example.com/b", httpStatus: 200 }),
    });
    assert.equal(wrongUrl.status, 400);
    assert.match((await wrongUrl.json()).error, /Captured URL/i);

    const okA = (await (await fetch(`${base}/api/contracts/${a.id}/baselines`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body: { a: true }, capturedUrl: "https://api.example.com/a", httpStatus: 200 }),
    })).json()).version;

    // Cross-endpoint read attempt must fail with 404
    const crossRead = await fetch(`${base}/api/contracts/${b.id}/baselines/${okA.id}`);
    assert.equal(crossRead.status, 404);
  });
});

test("9-12. Clearing preserves versions, re-approval increments counter, metadata PUT does not version, and legacy PUT creates versions", async () => {
  await withServer({}, async (base) => {
    const created = (await (await fetch(`${base}/api/contracts`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Orders", url: "https://api.example.com/orders", baseline: { v: 1 }, baselineStatus: 200 }),
    })).json());
    const id = created.contract.id;
    assert.equal(created.version.version, 1);
    assert.equal(created.contract.activeBaselineVersion, 1);

    // Metadata-only PUT must NOT create a new version
    const metaRes = await fetch(`${base}/api/contracts/${id}`, {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ description: "Updated orders" }),
    });
    assert.equal(metaRes.status, 200);
    assert.equal((await metaRes.json()).contract.baselineVersionCounter, 1);

    // Legacy PUT with structured baseline creates v2 through shared service
    const putBaseRes = await fetch(`${base}/api/contracts/${id}`, {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ baseline: { v: 2 }, baselineStatus: 201 }),
    });
    assert.equal(putBaseRes.status, 200);
    const putBaseData = await putBaseRes.json();
    assert.equal(putBaseData.version.version, 2);
    assert.equal(putBaseData.contract.activeBaselineVersion, 2);
    assert.equal(putBaseData.contract.baselineStatus, 201);

    // Clearing baseline preserves v1 & v2 and keeps counter at 2
    const clearRes = await fetch(`${base}/api/contracts/${id}`, {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ baseline: null }),
    });
    assert.equal(clearRes.status, 200);
    const cleared = (await clearRes.json()).contract;
    assert.equal(cleared.activeBaselineVersionId, null);
    assert.equal(cleared.activeBaselineVersion, null);
    assert.equal(cleared.baseline, null);
    assert.equal(cleared.baselineStatus, null);
    assert.equal(cleared.baselineVersionCounter, 2);

    const histAfterClear = await (await fetch(`${base}/api/contracts/${id}/baselines`)).json();
    assert.equal(histAfterClear.total, 2);
    assert.equal(histAfterClear.versions.every((v) => !v.active), true);

    // Re-approval after clearing MUST receive v3 (never reuse v1/v2)
    const v3Res = await fetch(`${base}/api/contracts/${id}/baselines`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body: { v: 3 }, capturedUrl: "https://api.example.com/orders", httpStatus: 200 }),
    });
    assert.equal(v3Res.status, 201);
    assert.equal((await v3Res.json()).version.version, 3);
  });
});

test("13 & 14. Missing baseline and unmigrated legacy contracts continue working in suite runner", async () => {
  const noBase = { id: makeObjectId(), name: "Draft", url: "https://api.example.com/draft", baseline: null, validationRules: null };
  const legacy = { id: makeObjectId(), name: "Legacy", url: "https://api.example.com/legacy", baseline: { id: 1 }, validationRules: null };

  const run = await runSuite([noBase, legacy], async () => ({
    status: 200, statusText: "OK", headers: {}, contentType: "application/json",
    body: JSON.stringify({ id: 2 }), size: 8, elapsed: 5,
  }));
  assert.equal(run.results[0].structuralStatus, "skipped");
  assert.equal(run.results[1].structuralStatus, "passed");
});

test("15 & 16. Migration dry-run makes zero writes and --apply is idempotent across reruns", async () => {
  const legacyStructured = {
    _id: makeObjectId(),
    name: "Legacy Users",
    url: "https://api.example.com/users",
    baseline: { id: 1 },
    baselineStatus: 200,
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    updatedAt: new Date("2026-02-01T00:00:00.000Z"),
  };
  const draft = {
    _id: makeObjectId(),
    name: "Draft Endpoint",
    url: "https://api.example.com/draft",
    baseline: null,
    baselineStatus: null,
  };
  const invalidLegacy = {
    _id: makeObjectId(),
    name: "Bad Legacy",
    url: "https://api.example.com/bad",
    baseline: "primitive",
    baselineStatus: 200,
  };

  const { contractModel, baselineVersionModel, versionStore, contractStore } = makeStores({
    contracts: [legacyStructured, draft, invalidLegacy],
  });

  // Dry-run performs ZERO writes
  const dryRun = await runBaselineMigration({ contractModel, baselineVersionModel, apply: false });
  assert.equal(dryRun.mode, "dry-run");
  assert.equal(dryRun.totalContracts, 3);
  assert.equal(dryRun.contractsWithStructuredBaselines, 1);
  assert.equal(dryRun.contractsWithoutBaselines, 1);
  assert.equal(dryRun.invalidLegacyBaselineCount, 1);
  assert.equal(dryRun.versionsToCreateCount, 1);
  assert.equal(versionStore.length, 0);
  assert.equal(contractStore[0].activeBaselineVersionId, undefined);

  // First --apply creates v1 with captureSource: "migration"
  const apply1 = await runBaselineMigration({ contractModel, baselineVersionModel, apply: true });
  assert.equal(apply1.appliedVersionsCreated, 1);
  assert.equal(apply1.appliedPointersUpdated, 1);
  assert.equal(versionStore.length, 1);
  assert.equal(versionStore[0].version, 1);
  assert.equal(versionStore[0].captureSource, "migration");
  assert.equal(versionStore[0].contentType, null);
  assert.equal(contractStore[0].activeBaselineVersion, 1);
  assert.equal(String(contractStore[0].activeBaselineVersionId), String(versionStore[0]._id));
  assert.equal(contractStore[0].baselineVersionCounter, 1);
  assert.equal(contractStore[2].baseline, "primitive"); // Never converted to {} or []

  // Second --apply is a complete no-op (idempotent)
  const apply2 = await runBaselineMigration({ contractModel, baselineVersionModel, apply: true });
  assert.equal(apply2.appliedVersionsCreated, 0);
  assert.equal(apply2.appliedPointersUpdated, 0);
  assert.equal(apply2.alreadyMigratedCount, 1);
  assert.equal(versionStore.length, 1);

  // Planner detects partial inconsistency safely
  const planInconsistent = planBaselineMigration({
    contracts: [{ ...legacyStructured, activeBaselineVersionId: makeObjectId(), baselineVersionCounter: 0 }],
    existingVersions: versionStore,
  });
  assert.ok(planInconsistent.inconsistentReferences.length >= 2);
});

test("17. BaselineVersion unique compound index { endpointId, version } rejects duplicates", async () => {
  const indexes = BaselineVersion.schema.indexes();
  assert.ok(
    indexes.some(([fields, opts]) => fields.endpointId === 1 && fields.version === 1 && opts?.unique === true),
    "Expected unique index on { endpointId: 1, version: 1 }",
  );
  assert.ok(
    indexes.some(([fields]) => fields.endpointId === 1 && fields.version === -1),
    "Expected descending version index on { endpointId: 1, version: -1 }",
  );

  const { baselineVersionModel } = makeStores();
  const endpointId = makeObjectId();
  await baselineVersionModel.create({ endpointId, version: 1, capturedUrl: "https://api.example.com/x", body: { ok: true }, capturedAt: new Date(), captureSource: "manual" });
  await assert.rejects(
    () => baselineVersionModel.create({ endpointId, version: 1, capturedUrl: "https://api.example.com/x", body: { ok: false }, capturedAt: new Date(), captureSource: "manual" }),
    (err) => err.code === 11000,
  );
});

test("18. Out-of-order concurrent saves cannot activate an older version over a newer save or clear", async () => {
  const endpointId = makeObjectId();
  const { contractModel, baselineVersionModel, contractStore } = makeStores({
    contracts: [{
      _id: endpointId,
      name: "Race Endpoint",
      url: "https://api.example.com/race",
      status: "active",
      baseline: null,
      baselineStatus: null,
      activeBaselineVersionId: null,
      activeBaselineVersion: null,
      baselineVersionCounter: 0,
      baselineOperationRevision: 0,
    }],
  });

  let releaseSlowSave;
  const slowGate = new Promise((resolve) => { releaseSlowSave = resolve; });
  let slowReserved;
  const slowReservedPromise = new Promise((resolve) => { slowReserved = resolve; });

  // Older request reserves v1 (rev 1), then pauses before activating
  const slowOp = createBaselineVersion({
    contractModel,
    baselineVersionModel,
    endpointId,
    body: { order: "older" },
    capturedUrl: "https://api.example.com/race",
    httpStatus: 200,
    onBeforeActivate: async () => {
      slowReserved();
      await slowGate;
    },
  });

  await slowReservedPromise;

  // Newer request reserves v2 (rev 2) and finishes activating first
  const fastOp = await createBaselineVersion({
    contractModel,
    baselineVersionModel,
    endpointId,
    body: { order: "newer" },
    capturedUrl: "https://api.example.com/race",
    httpStatus: 200,
  });
  assert.equal(fastOp.activated, true);
  assert.equal(fastOp.version.version, 2);

  // Release older request: it MUST NOT overwrite v2
  releaseSlowSave();
  const slowOutcome = await slowOp;
  assert.equal(slowOutcome.activated, false);
  assert.equal(slowOutcome.stale, true);
  assert.equal(contractStore[0].activeBaselineVersion, 2);
  assert.deepEqual(contractStore[0].baseline, { order: "newer" });

  // Clear bumps revision so an in-flight v3 cannot resurrect after clearing
  let releaseClearGate;
  const clearGate = new Promise((resolve) => { releaseClearGate = resolve; });
  let v3Ready;
  const v3ReadyPromise = new Promise((resolve) => { v3Ready = resolve; });
  const v3Op = createBaselineVersion({
    contractModel,
    baselineVersionModel,
    endpointId,
    body: { order: "during-clear" },
    capturedUrl: "https://api.example.com/race",
    httpStatus: 200,
    onBeforeActivate: async () => {
      v3Ready();
      await clearGate;
    },
  });
  await v3ReadyPromise;
  await clearActiveBaseline({ contractModel, endpointId });
  releaseClearGate();
  const v3Outcome = await v3Op;
  assert.equal(v3Outcome.activated, false);
  assert.equal(v3Outcome.stale, true);
  assert.equal(contractStore[0].activeBaselineVersion, null);
  assert.equal(contractStore[0].baseline, null);
});

test("Stage 0C.3.1: legacy PUT with metadata + baseline applies both atomically, preserves unrelated fields, and supports metadata-only/clear", async () => {
  const endpointId = makeObjectId();
  await withServer(
    {
      contracts: [{
        _id: endpointId,
        name: "Original Name",
        url: "https://api.example.com/mixed",
        description: "Original description",
        status: "active",
        baseline: null,
        baselineStatus: null,
        activeBaselineVersionId: null,
        activeBaselineVersion: null,
        baselineVersionCounter: 0,
        baselineOperationRevision: 0,
        validationRules: null,
      }],
    },
    async (base, { contractStore, versionStore }) => {
      // 1. Mixed legacy PUT updates metadata AND activates v1 in the same Contract update
      const mixedRes = await fetch(`${base}/api/contracts/${endpointId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Renamed Endpoint",
          description: "Updated with v1",
          baseline: { id: 1 },
          baselineStatus: 201,
        }),
      });
      assert.equal(mixedRes.status, 200);
      const mixedData = await mixedRes.json();
      assert.equal(mixedData.version.version, 1);
      assert.equal(mixedData.contract.name, "Renamed Endpoint");
      assert.equal(mixedData.contract.description, "Updated with v1");
      assert.equal(mixedData.contract.activeBaselineVersion, 1);
      assert.equal(mixedData.contract.baselineStatus, 201);
      assert.deepEqual(mixedData.contract.baseline, { id: 1 });

      // 2. Baseline-only PUT preserves unrelated metadata and omitted baselineStatus
      const baseOnlyRes = await fetch(`${base}/api/contracts/${endpointId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ baseline: { id: 2 } }),
      });
      assert.equal(baseOnlyRes.status, 200);
      const baseOnlyData = await baseOnlyRes.json();
      assert.equal(baseOnlyData.version.version, 2);
      assert.equal(baseOnlyData.contract.name, "Renamed Endpoint");
      assert.equal(baseOnlyData.contract.description, "Updated with v1");
      assert.equal(baseOnlyData.contract.baselineStatus, 201);

      // 3. Metadata-only PUT does not create a baseline version
      const metaOnlyRes = await fetch(`${base}/api/contracts/${endpointId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ description: "Metadata only edit" }),
      });
      assert.equal(metaOnlyRes.status, 200);
      assert.equal(versionStore.length, 2);
      assert.equal(contractStore[0].description, "Metadata only edit");
      assert.equal(contractStore[0].activeBaselineVersion, 2);

      // 4. Explicit baseline null clears active pointers/snapshot while retaining versions and counter
      const clearRes = await fetch(`${base}/api/contracts/${endpointId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ baseline: null }),
      });
      assert.equal(clearRes.status, 200);
      const cleared = (await clearRes.json()).contract;
      assert.equal(cleared.activeBaselineVersionId, null);
      assert.equal(cleared.activeBaselineVersion, null);
      assert.equal(cleared.baseline, null);
      assert.equal(cleared.baselineStatus, null);
      assert.equal(cleared.baselineVersionCounter, 2);
      assert.equal(versionStore.length, 2);
    },
  );
});

test("Stage 0C.3.1: stale legacy PUT with metadata + baseline returns 409 and does NOT apply metadata", async () => {
  const endpointId = makeObjectId();
  const stores = makeStores({
    contracts: [{
      _id: endpointId,
      name: "Original Name",
      url: "https://api.example.com/stale-mixed",
      description: "Keep me",
      status: "active",
      baseline: null,
      baselineStatus: null,
      activeBaselineVersionId: null,
      activeBaselineVersion: null,
      baselineVersionCounter: 0,
      baselineOperationRevision: 0,
      validationRules: [{ path: "id", type: "number", required: true }],
    }],
  });

  let releaseStalePut;
  const staleGate = new Promise((resolve) => { releaseStalePut = resolve; });
  let staleEnteredCreate;
  const staleEnteredPromise = new Promise((resolve) => { staleEnteredCreate = resolve; });
  const originalCreate = stores.baselineVersionModel.create.bind(stores.baselineVersionModel);

  stores.baselineVersionModel.create = async (data) => {
    const doc = await originalCreate(data);
    if (data.body?.tag === "stale-put") {
      staleEnteredCreate();
      await staleGate;
    }
    return doc;
  };

  const app = createApp({
    contractModel: stores.contractModel,
    baselineVersionModel: stores.baselineVersionModel,
    databaseConnected: () => true,
  });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}`;

  try {
    // Start legacy PUT carrying both metadata edits and a baseline snapshot
    const stalePutPromise = fetch(`${base}/api/contracts/${endpointId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "MUST NOT APPLY",
        description: "MUST NOT APPLY",
        status: "archived",
        validationRules: [{ path: "other", type: "string", required: false }],
        baseline: { id: 1, tag: "stale-put" },
        baselineStatus: 202,
      }),
    });

    await staleEnteredPromise;

    // A canonical POST completes first, reserving v2 and bumping baselineOperationRevision
    const winnerRes = await fetch(`${base}/api/contracts/${endpointId}/baselines`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        body: { id: 2, tag: "winner" },
        capturedUrl: "https://api.example.com/stale-mixed",
        httpStatus: 200,
      }),
    });
    assert.equal(winnerRes.status, 201);
    assert.equal((await winnerRes.json()).version.version, 2);

    // Now release the older legacy PUT — activation MUST fail with 409 and leave ALL metadata untouched
    releaseStalePut();
    const staleRes = await stalePutPromise;
    assert.equal(staleRes.status, 409);
    const staleData = await staleRes.json();
    assert.equal(staleData.success, false);
    assert.equal(staleData.stale, true);

    const saved = stores.contractStore[0];
    assert.equal(saved.name, "Original Name");
    assert.equal(saved.description, "Keep me");
    assert.equal(saved.status, "active");
    assert.deepEqual(saved.validationRules, [{ path: "id", type: "number", required: true }]);
    assert.equal(saved.activeBaselineVersion, 2);
    assert.equal(saved.baselineStatus, 200);
    assert.deepEqual(saved.baseline, { id: 2, tag: "winner" });
    assert.equal(staleData.contract.name, "Original Name");
    assert.equal(staleData.contract.description, "Keep me");
    assert.equal(staleData.contract.status, "active");
    assert.equal(stores.versionStore.length, 2);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
