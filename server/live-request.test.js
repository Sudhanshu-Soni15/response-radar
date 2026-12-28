import assert from "node:assert/strict";
import test from "node:test";
import http from "node:http";
import { executeLiveRequest, isPrivateIP, singleRequest, validateUrl } from "./live-request.js";
import { createApp } from "./server.js";

// ── URL validation ──────────────────────────────────────────────────────────

test("rejects non-http protocols", () => assert.throws(() => validateUrl("ftp://example.com"), /Only http.*https/));
test("rejects URLs with embedded credentials", () => assert.throws(() => validateUrl("https://user:pass@example.com"), /credentials/));
test("rejects malformed URLs", () => assert.throws(() => validateUrl("not a url"), /Invalid URL/));
test("rejects empty URL", () => assert.throws(() => validateUrl(""), /URL is required/));
test("accepts valid http URL", () => { const u = validateUrl("http://example.com/path"); assert.equal(u.hostname, "example.com"); });
test("accepts valid https URL", () => { const u = validateUrl("https://api.example.com/v1?key=123"); assert.equal(u.protocol, "https:"); });

// ── Private IP detection ────────────────────────────────────────────────────

test("blocks 127.0.0.1 (loopback)", () => assert.equal(isPrivateIP("127.0.0.1"), true));
test("blocks 10.x.x.x (class A private)", () => assert.equal(isPrivateIP("10.0.0.1"), true));
test("blocks 192.168.x.x (class C private)", () => assert.equal(isPrivateIP("192.168.1.1"), true));
test("blocks 172.16.x.x (class B private)", () => assert.equal(isPrivateIP("172.16.0.1"), true));
test("blocks 169.254.x.x (link-local)", () => assert.equal(isPrivateIP("169.254.1.1"), true));
test("blocks 0.0.0.0", () => assert.equal(isPrivateIP("0.0.0.0"), true));
test("blocks 100.64.x.x (CGNAT)", () => assert.equal(isPrivateIP("100.64.0.1"), true));
test("blocks multicast 224.x", () => assert.equal(isPrivateIP("224.0.0.1"), true));
test("blocks reserved 240.x", () => assert.equal(isPrivateIP("240.0.0.1"), true));
test("blocks IPv6 ::1 (loopback)", () => assert.equal(isPrivateIP("::1"), true));
test("blocks IPv6 fc00:: (unique local)", () => assert.equal(isPrivateIP("fc00::1"), true));
test("blocks IPv6 fe80:: (link-local)", () => assert.equal(isPrivateIP("fe80::1"), true));
test("blocks IPv6 ff02:: (multicast)", () => assert.equal(isPrivateIP("ff02::1"), true));
test("blocks mapped IPv4 ::ffff:127.0.0.1", () => assert.equal(isPrivateIP("::ffff:127.0.0.1"), true));
test("allows public IP 8.8.8.8", () => assert.equal(isPrivateIP("8.8.8.8"), false));
test("allows public IP 93.184.216.34", () => assert.equal(isPrivateIP("93.184.216.34"), false));
test("allows mapped public ::ffff:8.8.8.8", () => assert.equal(isPrivateIP("::ffff:8.8.8.8"), false));
test("blocks IPv4-mapped private addresses in hexadecimal form", () => assert.equal(isPrivateIP("::ffff:7f00:1"), true));
test("blocks expanded IPv6 loopback and reserved ranges", () => {
  assert.equal(isPrivateIP("0:0:0:0:0:0:0:1"), true);
  assert.equal(isPrivateIP("2001:db8::1"), true);
  assert.equal(isPrivateIP("2002::1"), true);
});
test("blocks malformed and scoped IPv6 addresses", () => {
  assert.equal(isPrivateIP("not-an-ip"), true);
  assert.equal(isPrivateIP("fe80::1%eth0"), true);
});
test("allows public IPv4, IPv6, and DNS64 IPv6 with public embedded IPv4", async () => {
  const response = { redirect: false, status: 200, headers: {}, body: "{}", elapsed: 0 };
  for (const address of [
    "93.184.216.34",
    "2606:2800:220:1:248:1893:25c8:1946",
    "64:ff9b::ac43:a797",
  ]) {
    assert.equal(isPrivateIP(address), false, `${address} should be public`);
    let pinnedAddress;
    const result = await executeLiveRequest("https://public.example", {
      lookupFn: async () => [{ address, family: address.includes(":") ? 6 : 4 }],
      requestFn: async (_url, ip) => { pinnedAddress = ip; return { ...response }; },
    });
    assert.equal(pinnedAddress, address);
    assert.equal(result.status, 200);
  }
});
test("blocks DNS64 IPv6 addresses whose embedded IPv4 is prohibited", () => {
  assert.equal(isPrivateIP("64:ff9b::a00:1"), true);
});
test("blocks unusual IPv4 URL representations after URL canonicalization", async () => {
  let called = false;
  await assert.rejects(executeLiveRequest("http://2130706433", {
    requestFn: async () => { called = true; },
  }), /private, loopback, or reserved/);
  assert.equal(called, false);
});
test("rejects mixed public and private DNS answers", async () => {
  await assert.rejects(executeLiveRequest("http://mixed.example", {
    lookupFn: async (_host, options) => {
      assert.deepEqual(options, { all: true, verbatim: true });
      return [{ address: "93.184.216.34", family: 4 }, { address: "10.0.0.8", family: 4 }];
    },
    requestFn: async () => assert.fail("request must not be made"),
  }), /private, loopback, or reserved/);
});
test("connects only through a vetted address from the complete DNS result", async () => {
  let connectedAddress;
  const response = { redirect: false, status: 200, headers: {}, body: "{}", elapsed: 0 };
  const result = await executeLiveRequest("https://api.example", {
    lookupFn: async () => [
      { address: "93.184.216.34", family: 4 },
      { address: "2606:2800:220:1:248:1893:25c8:1946", family: 6 },
    ],
    requestFn: async (_url, address) => { connectedAddress = address; return { ...response }; },
  });
  assert.equal(connectedAddress, "93.184.216.34");
  assert.equal(result.status, 200);
});
test("validates redirect destinations before making the next request", async () => {
  let calls = 0;
  await assert.rejects(executeLiveRequest("http://public.example", {
    lookupFn: async (host) => [{ address: host === "public.example" ? "93.184.216.34" : "127.0.0.1", family: 4 }],
    requestFn: async () => { calls += 1; return { redirect: true, location: "http://127.0.0.1/private" }; },
  }), /private, loopback, or reserved/);
  assert.equal(calls, 1);
});

async function withHttpServer(handler, run) {
  const server = http.createServer(handler);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try { await run(new URL(`http://127.0.0.1:${server.address().port}/`)); }
  finally { await new Promise((resolve) => server.close(resolve)); }
}

test("single request enforces its timeout", async () => {
  await withHttpServer((_req, res) => setTimeout(() => res.end("late"), 100), async (url) => {
    await assert.rejects(singleRequest(url, "127.0.0.1", { timeoutMs: 20 }), /timed out/);
  });
});

test("single request rejects responses over 1 MB", async () => {
  await withHttpServer((_req, res) => {
    res.writeHead(200, { "Content-Length": String(1024 * 1024 + 1) });
    res.end(Buffer.alloc(1024 * 1024 + 1, 97));
  }, async (url) => {
    await assert.rejects(singleRequest(url, "127.0.0.1"), /maximum allowed size of 1 MB/);
  });
});

// ── Live request API route (mocked external HTTP) ───────────────────────────

const mockSuccess = async () => ({
  status: 200, statusText: "OK",
  headers: { "content-type": "application/json; charset=utf-8", "x-powered-by": "Express" },
  contentType: "application/json; charset=utf-8",
  body: '{"id":1,"name":"Test User","email":"test@example.com"}',
  size: 53, elapsed: 42,
});

const mockError = async () => { throw new Error("Connection refused by the remote server."); };

const mockNonJson = async () => ({
  status: 200, statusText: "OK",
  headers: { "content-type": "text/html; charset=utf-8" },
  contentType: "text/html; charset=utf-8",
  body: "<html><body>Hello</body></html>",
  size: 30, elapsed: 15,
});

const mockServerError = async () => ({
  status: 500, statusText: "Internal Server Error",
  headers: { "content-type": "application/json" },
  contentType: "application/json",
  body: '{"error":"Something went wrong"}',
  size: 31, elapsed: 100,
});

async function withLiveApp(performLiveRequest, run, appOptions = {}) {
  const app = createApp({ performLiveRequest, databaseConnected: () => false, ...appOptions });
  const server = await new Promise((resolve) => { const s = app.listen(0, () => resolve(s)); });
  try { await run(`http://127.0.0.1:${server.address().port}`); } finally { await new Promise((r) => server.close(r)); }
}

test("POST /api/live-request returns response on success", async () => {
  await withLiveApp(mockSuccess, async (base) => {
    const res = await fetch(`${base}/api/live-request`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: "https://api.example.com/test" }) });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.equal(data.status, 200);
    assert.equal(data.elapsed, 42);
    assert.ok(data.body.includes("Test User"));
  });
});

test("POST /api/live-request rejects missing URL", async () => {
  await withLiveApp(mockSuccess, async (base) => {
    const res = await fetch(`${base}/api/live-request`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({}) });
    assert.equal(res.status, 400);
    const data = await res.json();
    assert.equal(data.success, false);
    assert.ok(data.error.includes("URL"));
  });
});

test("POST /api/live-request rejects empty URL string", async () => {
  await withLiveApp(mockSuccess, async (base) => {
    const res = await fetch(`${base}/api/live-request`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: "   " }) });
    assert.equal(res.status, 400);
  });
});

test("POST /api/live-request forwards error from request execution", async () => {
  await withLiveApp(mockError, async (base) => {
    const res = await fetch(`${base}/api/live-request`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: "https://example.com" }) });
    assert.equal(res.status, 400);
    const data = await res.json();
    assert.equal(data.success, false);
    assert.ok(data.error.includes("Connection refused"));
  });
});

test("POST /api/live-request returns non-JSON response", async () => {
  await withLiveApp(mockNonJson, async (base) => {
    const res = await fetch(`${base}/api/live-request`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: "https://example.com" }) });
    const data = await res.json();
    assert.equal(data.success, true);
    assert.ok(data.contentType.includes("text/html"));
    assert.ok(data.body.includes("<html>"));
  });
});

test("POST /api/live-request passes through non-2xx target status", async () => {
  await withLiveApp(mockServerError, async (base) => {
    const res = await fetch(`${base}/api/live-request`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: "https://api.example.com/fail" }) });
    assert.equal(res.status, 200); // proxy call itself succeeded
    const data = await res.json();
    assert.equal(data.success, true);
    assert.equal(data.status, 500); // target returned 500
  });
});

test("live request rate limit returns 429 after the configured allowance", async () => {
  await withLiveApp(mockSuccess, async (base) => {
    const options = { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: "https://example.com" }) };
    assert.equal((await fetch(`${base}/api/live-request`, options)).status, 200);
    const limited = await fetch(`${base}/api/live-request`, options);
    assert.equal(limited.status, 429);
    assert.ok(limited.headers.get("retry-after"));
  }, { liveRequestRateLimit: 1 });
});

test("CORS allows configured origins and omits unlisted origins", async () => {
  await withLiveApp(mockSuccess, async (base) => {
    const allowed = await fetch(`${base}/api/health`, { headers: { Origin: "https://frontend.example" } });
    assert.equal(allowed.headers.get("access-control-allow-origin"), "https://frontend.example");
    const denied = await fetch(`${base}/api/health`, { headers: { Origin: "https://attacker.example" } });
    assert.equal(denied.headers.get("access-control-allow-origin"), null);
  }, { allowedOrigins: ["https://frontend.example"] });
});

// ── Contract CRUD (mocked model) ────────────────────────────────────────────

const contractRecords = [];
const versionRecords = [];
let contractNextId = 1;
let versionNextId = 1;
function applyMockUpdate(doc, update) {
  const next = { ...doc };
  for (const [k, v] of Object.entries(update)) {
    if (k === "$inc") for (const [f, d] of Object.entries(v)) next[f] = (typeof next[f] === "number" ? next[f] : 0) + d;
    else if (k === "$set") Object.assign(next, v);
    else if (k === "$max") for (const [f, m] of Object.entries(v)) next[f] = Math.max(typeof next[f] === "number" ? next[f] : -Infinity, m);
    else next[k] = v;
  }
  next.updatedAt = new Date();
  return next;
}
const contractModel = {
  async create(data) {
    const record = { ...data, _id: String(contractNextId), createdAt: new Date(), updatedAt: new Date() };
    contractNextId++; contractRecords.push(record); return record;
  },
  find() {
    return { sort() { return this; }, limit() { return this; }, async lean() { return [...contractRecords].reverse(); } };
  },
  findById(id) {
    const doc = contractRecords.find((r) => String(r._id) === String(id)) || null;
    return { lean() { return Promise.resolve(doc); } };
  },
  findOneAndUpdate(filter, update) {
    const idx = contractRecords.findIndex((r) => Object.entries(filter).every(([k, v]) => v === null ? (r[k] === null || r[k] === undefined) : String(r[k]) === String(v)));
    if (idx === -1) return { lean() { return Promise.resolve(null); } };
    contractRecords[idx] = applyMockUpdate(contractRecords[idx], update);
    return { lean() { return Promise.resolve(contractRecords[idx]); } };
  },
  findByIdAndUpdate(id, update) {
    const idx = contractRecords.findIndex((r) => String(r._id) === String(id));
    if (idx === -1) return { lean() { return Promise.resolve(null); } };
    contractRecords[idx] = applyMockUpdate(contractRecords[idx], update);
    return { lean() { return Promise.resolve(contractRecords[idx]); } };
  },
  async findByIdAndDelete(id) {
    const idx = contractRecords.findIndex((r) => String(r._id) === String(id));
    if (idx === -1) return null;
    return contractRecords.splice(idx, 1)[0];
  },
};
const baselineVersionModel = {
  async create(data) {
    const doc = { ...data, _id: `bv-${versionNextId++}`, createdAt: new Date() };
    versionRecords.push(doc);
    return doc;
  },
  find(query = {}) {
    const matched = versionRecords.filter((v) => !query.endpointId || String(v.endpointId) === String(query.endpointId));
    return { sort() { return { async lean() { return [...matched].sort((a, b) => b.version - a.version); } }; } };
  },
  findOne(query = {}) {
    const doc = versionRecords.find((v) => Object.entries(query).every(([k, val]) => String(v[k]) === String(val))) || null;
    return { async lean() { return doc; } };
  },
};

async function withContractApp(run) {
  contractRecords.length = 0; versionRecords.length = 0; contractNextId = 1; versionNextId = 1;
  const app = createApp({ contractModel, baselineVersionModel, databaseConnected: () => true, performLiveRequest: mockSuccess });
  const server = await new Promise((resolve) => { const s = app.listen(0, () => resolve(s)); });
  try { await run(`http://127.0.0.1:${server.address().port}`); } finally { await new Promise((r) => server.close(r)); }
}

test("creates and retrieves a contract", async () => {
  await withContractApp(async (base) => {
    const created = await fetch(`${base}/api/contracts`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "User API", url: "https://api.example.com/users/1", baseline: { id: 1 }, baselineStatus: 200 }) });
    assert.equal(created.status, 201);
    const createdData = await created.json();
    assert.equal(createdData.contract.name, "User API");
    assert.equal(createdData.contract.url, "https://api.example.com/users/1");

    const listed = await fetch(`${base}/api/contracts`);
    const listedData = await listed.json();
    assert.equal(listedData.success, true);
    assert.equal(listedData.contracts.length, 1);
    assert.equal(listedData.contracts[0].url, "https://api.example.com/users/1");
  });
});

test("updates a contract baseline", async () => {
  await withContractApp(async (base) => {
    const created = await fetch(`${base}/api/contracts`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "Posts API", url: "https://api.example.com/posts/1", baseline: { title: "Old" }, baselineStatus: 200 }) });
    const { contract } = await created.json();

    const updated = await fetch(`${base}/api/contracts/${contract.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ baseline: { title: "New", body: "Content" } }) });
    assert.equal(updated.status, 200);
    const updatedData = await updated.json();
    assert.equal(updatedData.contract.baseline.title, "New");
    assert.equal(updatedData.contract.baseline.body, "Content");
  });
});

test("creates separate contracts, updates only the selected ID, and retrieves both", async () => {
  await withContractApp(async (base) => {
    const save = (name, url, baseline) => fetch(`${base}/api/contracts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, url, baseline, baselineStatus: 200 }),
    });
    const contractAResponse = await save("Contract A", "https://api.example.com/a", { version: 1 });
    const contractA = (await contractAResponse.json()).contract;
    const contractBResponse = await save("Contract B", "https://api.example.com/b", { version: 1 });
    const contractB = (await contractBResponse.json()).contract;

    const updatedAResponse = await fetch(`${base}/api/contracts/${contractA.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Contract A", url: "https://api.example.com/a", baseline: { version: 2 } }),
    });
    assert.equal(updatedAResponse.status, 200);
    assert.equal((await updatedAResponse.json()).contract.id, contractA.id);

    // This GET models both the immediate client refresh and a later reload.
    const listedResponse = await fetch(`${base}/api/contracts`);
    const contracts = (await listedResponse.json()).contracts;
    assert.equal(contracts.length, 2);
    assert.deepEqual(contracts.find((contract) => contract.id === contractA.id).baseline, { version: 2 });
    assert.deepEqual(contracts.find((contract) => contract.id === contractB.id).baseline, { version: 1 });
    assert.equal(contracts.find((contract) => contract.id === contractB.id).url, "https://api.example.com/b");
  });
});

test("deletes a contract", async () => {
  await withContractApp(async (base) => {
    const created = await fetch(`${base}/api/contracts`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "Delete me", url: "https://api.example.com/del", baseline: {}, baselineStatus: 200 }) });
    const { contract } = await created.json();

    const deleted = await fetch(`${base}/api/contracts/${contract.id}`, { method: "DELETE" });
    assert.equal(deleted.status, 200);
    assert.equal((await deleted.json()).success, true);

    const listed = await fetch(`${base}/api/contracts`);
    assert.equal((await listed.json()).contracts.length, 0);
  });
});

test("returns 404 for non-existent contract update", async () => {
  await withContractApp(async (base) => {
    const res = await fetch(`${base}/api/contracts/999`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "X" }) });
    assert.equal(res.status, 404);
  });
});

test("returns 503 for contracts when database is unavailable", async () => {
  const app = createApp({ databaseConnected: () => false, performLiveRequest: mockSuccess });
  const server = await new Promise((resolve) => { const s = app.listen(0, () => resolve(s)); });
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const get = await fetch(`${base}/api/contracts`);
    assert.equal(get.status, 503);
    const post = await fetch(`${base}/api/contracts`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "X", url: "https://x.com", baseline: {} }) });
    assert.equal(post.status, 503);
  } finally { await new Promise((r) => server.close(r)); }
});

test("rejects contract creation with missing fields", async () => {
  await withContractApp(async (base) => {
    const res = await fetch(`${base}/api/contracts`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "No URL" }) });
    assert.equal(res.status, 400);
    assert.ok((await res.json()).error.includes("required"));
  });
});

// ── Verify existing tests still conceptually pass ───────────────────────────

test("existing health endpoint still works", async () => {
  const app = createApp({ databaseConnected: () => false, performLiveRequest: mockSuccess });
  const server = await new Promise((resolve) => { const s = app.listen(0, () => resolve(s)); });
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/health`);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.equal(data.app, "ResponseRadar");
  } finally { await new Promise((r) => server.close(r)); }
});
