import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "./server.js";

const records = [];
let nextId = 1;
const model = {
  async create(value) {
    const record = { ...value, _id: String(nextId), createdAt: new Date(`2026-01-0${nextId}T00:00:00.000Z`) };
    nextId += 1; records.push(record); return record;
  },
  find() { return { sort() { return this; }, limit() { return this; }, async lean() { return [...records].reverse(); } }; },
  async deleteMany() { const deletedCount = records.length; records.length = 0; return { deletedCount }; },
};

async function withServer(run) {
  const app = createApp({ model, databaseConnected: () => true });
  const server = await new Promise((resolve) => { const instance = app.listen(0, () => resolve(instance)); });
  try { await run(`http://127.0.0.1:${server.address().port}`); } finally { await new Promise((resolve) => server.close(resolve)); }
}

test("saves and retrieves comparisons through persistence endpoints", async () => {
  records.length = 0; nextId = 1;
  await withServer(async (baseUrl) => {
    const saved = await fetch(`${baseUrl}/api/comparisons`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "Price contract", source: "API comparison", baseline: { user: { price: 25 } }, latest: { user: { price: "25", region: "IN" } } }) });
    assert.equal(saved.status, 201);
    const savedBody = await saved.json();
    assert.equal(savedBody.comparison.result.summary.breaking, 1);
    assert.equal(savedBody.comparison.result.summary.added, 1);
    const listed = await fetch(`${baseUrl}/api/comparisons`);
    const listedBody = await listed.json();
    assert.equal(listedBody.comparisons.length, 1);
    assert.equal(listedBody.comparisons[0].name, "Price contract");
  });
});

test("clears persisted comparisons", async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/comparisons`, { method: "DELETE" });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).deletedCount, 1);
  });
});
