import assert from "node:assert/strict";
import test from "node:test";
import mongoose from "mongoose";
import { createApp } from "./server.js";
import { runSuite } from "./suite-runner.js";
import { normalizeEndpointUrl } from "./url-identity.js";
import { buildContractsAuditReport } from "./scripts/audit-contracts.js";
import { normalizeUrl as clientNormalizeUrl } from "../client/src/utils/formatters.js";

function makeObjectId() {
  return new mongoose.Types.ObjectId().toHexString();
}

function makeContractModel(initial = []) {
  const store = [...initial];
  return {
    store,
    find(query = {}) {
      const matched = query._id?.$in
        ? store.filter((doc) => query._id.$in.includes(String(doc._id)))
        : [...store];
      return {
        sort() { return this; },
        limit() { return this; },
        async lean() { return [...matched].reverse(); },
      };
    },
    async create(data) {
      const now = new Date();
      const doc = { _id: makeObjectId(), ...data, createdAt: now, updatedAt: now };
      store.push(doc);
      return doc;
    },
    findById(id) {
      const doc = store.find((item) => String(item._id) === String(id)) || null;
      return { async lean() { return doc; } };
    },
    findByIdAndUpdate(id, update) {
      const idx = store.findIndex((item) => String(item._id) === String(id));
      if (idx === -1) return { async lean() { return null; } };
      store[idx] = { ...store[idx], ...update, updatedAt: new Date() };
      return { async lean() { return store[idx]; } };
    },
    async findByIdAndDelete(id) {
      const idx = store.findIndex((item) => String(item._id) === String(id));
      if (idx === -1) return null;
      return store.splice(idx, 1)[0];
    },
  };
}

function makeSuiteModel(suites = []) {
  return {
    findById(id) {
      const doc = suites.find((s) => String(s._id) === String(id)) || null;
      return { async lean() { return doc; } };
    },
  };
}

function makeSuiteRunModel() {
  const runs = [];
  return {
    async create(doc) {
      const created = { _id: makeObjectId(), ...doc, createdAt: new Date() };
      runs.push(created);
      return created;
    },
  };
}

async function withServer({ contracts = [], suites = [], performLiveRequest } = {}, run) {
  const contractModel = makeContractModel(contracts);
  const app = createApp({
    contractModel,
    suiteModel: makeSuiteModel(suites),
    suiteRunModel: makeSuiteRunModel(),
    databaseConnected: () => true,
    performLiveRequest: performLiveRequest || (async () => ({
      status: 200,
      statusText: "OK",
      headers: {},
      contentType: "application/json",
      body: JSON.stringify({ id: 1, name: "Ada" }),
      size: 22,
      elapsed: 12,
    })),
  });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  try {
    await run(`http://127.0.0.1:${server.address().port}`, contractModel.store);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test("1 & 2. Legacy contracts serialize with default metadata and preserve IDs", async () => {
  const legacyId = makeObjectId();
  const legacy = {
    _id: legacyId,
    name: "Legacy Users",
    url: "https://API.Example.com:443/users/?page=1#top",
    baseline: { id: 1 },
    baselineStatus: 200,
    validationRules: null,
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    updatedAt: new Date("2026-01-02T00:00:00.000Z"),
  };

  await withServer({ contracts: [legacy] }, async (base) => {
    const res = await fetch(`${base}/api/contracts`);
    assert.equal(res.status, 200);
    const data = await res.json();
    const c = data.contracts[0];
    assert.equal(c.id, legacyId);
    assert.equal(c.endpointId, legacyId);
    assert.equal(c.method, "GET");
    assert.equal(c.status, "active");
    assert.equal(c.description, "");
    assert.equal(c.normalizedUrl, "https://api.example.com/users/?page=1");
    assert.equal(c.hasBaseline, true);
    assert.equal(c.baselineStatus, 200);
    assert.deepEqual(c.baseline, { id: 1 });
  });
});

test("3 & 4. Endpoint metadata is validated and unsupported HTTP methods are rejected", async () => {
  await withServer({}, async (base) => {
    const badMethod = await fetch(`${base}/api/contracts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Create", url: "https://api.example.com/users", method: "POST" }),
    });
    assert.equal(badMethod.status, 400);
    assert.match((await badMethod.json()).error, /Unsupported HTTP method/i);

    const badStatus = await fetch(`${base}/api/contracts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Bad Status", url: "https://api.example.com/users", status: "deleted" }),
    });
    assert.equal(badStatus.status, 400);

    const badDesc = await fetch(`${base}/api/contracts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Bad Desc", url: "https://api.example.com/users", description: 42 }),
    });
    assert.equal(badDesc.status, 400);

    const valid = await fetch(`${base}/api/contracts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Users",
        url: "https://api.example.com/users",
        method: "get",
        description: "Primary user list",
        status: "active",
      }),
    });
    assert.equal(valid.status, 201);
    const created = (await valid.json()).contract;
    assert.equal(created.method, "GET");
    assert.equal(created.description, "Primary user list");
    assert.equal(created.status, "active");

    // PUT validates metadata and keeps URL immutable
    const badPutMethod = await fetch(`${base}/api/contracts/${created.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ method: "DELETE" }),
    });
    assert.equal(badPutMethod.status, 400);

    const updated = await fetch(`${base}/api/contracts/${created.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        url: "https://mutated.example.com/other",
        description: "Updated description",
        status: "archived",
      }),
    });
    assert.equal(updated.status, 200);
    const updatedContract = (await updated.json()).contract;
    assert.equal(updatedContract.url, "https://api.example.com/users");
    assert.equal(updatedContract.description, "Updated description");
    assert.equal(updatedContract.status, "archived");
  });
});

test("5. Multiple contracts with the same normalized URL remain allowed", async () => {
  await withServer({}, async (base) => {
    const first = await fetch(`${base}/api/contracts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Users (Tenant A)", url: "https://api.example.com/users" }),
    });
    const second = await fetch(`${base}/api/contracts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Users (Tenant B)", url: "https://API.EXAMPLE.COM/users#frag" }),
    });
    assert.equal(first.status, 201);
    assert.equal(second.status, 201);
    const c1 = (await first.json()).contract;
    const c2 = (await second.json()).contract;
    assert.notEqual(c1.id, c2.id);
    assert.equal(c1.normalizedUrl, c2.normalizedUrl);

    const list = await (await fetch(`${base}/api/contracts`)).json();
    assert.equal(list.contracts.length, 2);
  });
});

test("6-9. Backend URL normalization matches Stage 0B.4.1 client normalizeUrl verbatim", () => {
  const samples = [
    "https://api.example.com",
    "https://api.example.com/",
    "https://API.Example.com:443/users",
    "http://api.example.com:80/users/",
    "https://api.example.com/users//",
    "https://api.example.com/users/?page=1",
    "https://api.example.com/users?page=1",
    "https://api.example.com/users/?next=/",
    "https://api.example.com/users/?next=",
    "https://api.example.com/items?a=1&b=2",
    "https://api.example.com/items?b=2&a=1",
    "https://api.example.com/items?tag=a&tag=b",
    "https://api.example.com/items?empty=",
    "https://api.example.com/users/1#profile",
    "https://api.example.com/users/1/#top",
    "not a url",
    "   ",
    "",
  ];
  for (const sample of samples) {
    assert.equal(
      normalizeEndpointUrl(sample),
      clientNormalizeUrl(sample),
      `Mismatch for ${JSON.stringify(sample)}`,
    );
  }
  assert.notEqual(
    normalizeEndpointUrl("https://api.example.com/users"),
    normalizeEndpointUrl("https://api.example.com/users/"),
  );
  assert.equal(
    normalizeEndpointUrl("https://api.example.com"),
    normalizeEndpointUrl("https://api.example.com/"),
  );
  assert.equal(
    normalizeEndpointUrl("https://api.example.com/users/1#a"),
    normalizeEndpointUrl("https://api.example.com/users/1#b"),
  );
});

test("10-13. Endpoints without baseline can be registered, cannot be compared/validated, and preserve existing baselines", async () => {
  await withServer({}, async (base) => {
    const reg = await fetch(`${base}/api/contracts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Draft Endpoint", url: "https://api.example.com/draft" }),
    });
    assert.equal(reg.status, 201);
    const draft = (await reg.json()).contract;
    assert.equal(draft.hasBaseline, false);
    assert.equal(draft.baseline, null);
    assert.equal(draft.baselineStatus, null);

    // Rejects primitive baseline on registration
    const prim = await fetch(`${base}/api/contracts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Bad", url: "https://api.example.com/bad", baseline: "primitive" }),
    });
    assert.equal(prim.status, 400);

    // Cannot validate against contract with missing baseline
    const valRes = await fetch(`${base}/api/contracts/${draft.id}/validate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ response: { id: 1 } }),
    });
    assert.equal(valRes.status, 400);
    assert.match((await valRes.json()).error, /No approved baseline/i);

    // Cannot compare against missing (null) baseline
    const cmpRes = await fetch(`${base}/api/compare`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ baseline: draft.baseline, latest: { id: 1 } }),
    });
    assert.equal(cmpRes.status, 400);

    // Approving baseline preserves contract ID and flips hasBaseline to true
    const approved = await fetch(`${base}/api/contracts/${draft.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ baseline: { id: 1, name: "Ada" }, baselineStatus: 200 }),
    });
    assert.equal(approved.status, 200);
    const approvedContract = (await approved.json()).contract;
    assert.equal(approvedContract.id, draft.id);
    assert.equal(approvedContract.hasBaseline, true);
    assert.deepEqual(approvedContract.baseline, { id: 1, name: "Ada" });
    assert.equal(approvedContract.baselineStatus, 200);

    // Validation now succeeds once approved baseline exists
    const valAfter = await fetch(`${base}/api/contracts/${draft.id}/validate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ response: { id: 1, name: "Ada" } }),
    });
    assert.equal(valAfter.status, 200);
    assert.equal((await valAfter.json()).passed, true);
  });
});

test("14 & 15. Suite execution skips missing-baseline comparison cleanly without crashing baseline-equipped endpoints", async () => {
  const noBaseId = makeObjectId();
  const withBaseId = makeObjectId();
  const contracts = [
    { id: noBaseId, name: "Awaiting Baseline", url: "https://api.example.com/new", baseline: null, validationRules: null },
    { id: withBaseId, name: "Approved", url: "https://api.example.com/ok", baseline: { id: 1, name: "Ada" }, validationRules: null },
  ];

  const run = await runSuite(contracts, async () => ({
    status: 200,
    statusText: "OK",
    headers: {},
    contentType: "application/json",
    body: JSON.stringify({ id: 2, name: "Grace" }),
    size: 25,
    elapsed: 10,
  }));

  const missing = run.results.find((r) => r.contractId === noBaseId);
  const ok = run.results.find((r) => r.contractId === withBaseId);
  assert.equal(missing.hasBaseline, false);
  assert.equal(missing.structuralStatus, "skipped");
  assert.equal(missing.structuralSkipReason, "No approved baseline exists for this endpoint.");
  assert.equal(missing.status, "skipped");
  assert.equal(ok.hasBaseline, true);
  assert.equal(ok.structuralStatus, "passed");
  assert.equal(ok.status, "passed");
  assert.equal(run.overallStatus, "passed");
});

test("16. Old clients sending baseline in POST /api/contracts continue working unchanged", async () => {
  await withServer({}, async (base) => {
    const res = await fetch(`${base}/api/contracts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Classic Client",
        url: "https://api.example.com/classic",
        baseline: { ok: true },
        baselineStatus: 200,
      }),
    });
    assert.equal(res.status, 201);
    const { contract } = await res.json();
    assert.equal(contract.hasBaseline, true);
    assert.equal(contract.endpointId, contract.id);
    assert.deepEqual(contract.baseline, { ok: true });
    assert.equal(contract.method, "GET");
    assert.equal(contract.status, "active");
  });
});

test("buildContractsAuditReport reports duplicates, invalid URLs, missing/non-structured baselines, bad rules, and suite refs read-only", () => {
  const contracts = [
    { _id: "c1", name: "Users A", url: "https://api.example.com/users", baseline: { id: 1 }, validationRules: null },
    { _id: "c2", name: "Users B", url: "https://API.example.com/users#hash", baseline: null, validationRules: [{ path: "id" }] },
    { _id: "c3", name: "Bad URL", url: "not-a-url", baseline: "primitive", validationRules: null },
  ];
  const suites = [{ _id: "s1", name: "Smoke", contractIds: ["c1"] }];

  const report = buildContractsAuditReport({ contracts, suites });
  assert.equal(report.readOnly, true);
  assert.equal(report.totalContracts, 3);
  assert.equal(report.validUrlCount, 2);
  assert.equal(report.invalidUrlCount, 1);
  assert.equal(report.duplicateGroups.length, 1);
  assert.deepEqual(report.duplicateGroups[0].contracts.map((c) => c.id), ["c1", "c2"]);
  assert.equal(report.referencedBySuites.length, 1);
  assert.equal(report.referencedBySuites[0].id, "c1");
  assert.equal(report.unreferencedContracts.length, 2);
  assert.deepEqual(report.missingBaselines.map((c) => c.id), ["c2"]);
  assert.deepEqual(report.nonStructuredBaselines.map((c) => c.id), ["c3"]);
  assert.deepEqual(report.invalidValidationRules.map((c) => c.id), ["c2"]);
});
