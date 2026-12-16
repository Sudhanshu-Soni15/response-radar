import assert from "node:assert/strict";
import test from "node:test";
import { createApp, stopServer, setupGracefulShutdown } from "./server.js";
import {
  connectDatabase,
  disconnectDatabase,
  isDatabaseConfigured,
  isDatabaseConnected,
  resetConnectionState,
  getRetryStatus,
} from "./db.js";

// Helper to create an in-memory mock Mongoose instance
function createMockMongoose({ connectFn, disconnectFn } = {}) {
  const instance = {
    connection: {
      readyState: 0,
    },
    connect: async (uri, options) => {
      if (connectFn) {
        return connectFn(uri, options);
      }
      instance.connection.readyState = 1;
    },
    disconnect: async () => {
      if (disconnectFn) {
        return disconnectFn();
      }
      instance.connection.readyState = 0;
    },
  };
  return instance;
}

// ── Test 1: Initial database connection succeeds ─────────────────────────────
test("1. Initial database connection succeeds", async () => {
  resetConnectionState();
  const mockMongoose = createMockMongoose();

  const connected = await connectDatabase({
    uri: "mongodb://fake:27017/test",
    mongooseInstance: mockMongoose,
    autoRetry: false,
  });

  assert.equal(connected, true);
  assert.equal(isDatabaseConnected(mockMongoose), true);
  assert.equal(getRetryStatus().isScheduled, false);

  await disconnectDatabase(mockMongoose);
  assert.equal(isDatabaseConnected(mockMongoose), false);
});

// ── Test 2: Initial connection fails but a later retry succeeds ───────────────
test("2. Initial connection fails but a later retry succeeds", async () => {
  resetConnectionState();
  let attempts = 0;

  const mockMongoose = createMockMongoose({
    connectFn: async () => {
      attempts += 1;
      if (attempts === 1) {
        throw new Error("Atlas connection timeout on first try");
      }
      mockMongoose.connection.readyState = 1;
    },
  });

  // Start with very short retry delay for fast test execution
  const firstAttempt = await connectDatabase({
    uri: "mongodb://fake:27017/test",
    initialDelayMs: 20,
    maxDelayMs: 100,
    factor: 2,
    autoRetry: true,
    mongooseInstance: mockMongoose,
  });

  // First attempt should fail gracefully without crashing
  assert.equal(firstAttempt, false);
  assert.equal(isDatabaseConnected(mockMongoose), false);
  assert.equal(attempts, 1);
  assert.equal(getRetryStatus().isScheduled, true);

  // Wait for the retry to fire
  await new Promise((resolve) => setTimeout(resolve, 60));

  // The second attempt must have executed and succeeded
  assert.equal(attempts, 2);
  assert.equal(isDatabaseConnected(mockMongoose), true);
  assert.equal(getRetryStatus().isScheduled, false);

  await disconnectDatabase(mockMongoose);
});

// ── Test 3: Retry attempts do not overlap ────────────────────────────────────
test("3. Retry attempts do not overlap or create duplicate connections", async () => {
  resetConnectionState();
  let connectCalls = 0;

  const mockMongoose = createMockMongoose({
    connectFn: async () => {
      connectCalls += 1;
      // Simulate connection handshake latency
      await new Promise((r) => setTimeout(r, 40));
      mockMongoose.connection.readyState = 1;
    },
  });

  // Call connectDatabase 3 times concurrently
  const [res1, res2, res3] = await Promise.all([
    connectDatabase({ uri: "mongodb://fake:27017/test", mongooseInstance: mockMongoose, autoRetry: false }),
    connectDatabase({ uri: "mongodb://fake:27017/test", mongooseInstance: mockMongoose, autoRetry: false }),
    connectDatabase({ uri: "mongodb://fake:27017/test", mongooseInstance: mockMongoose, autoRetry: false }),
  ]);

  // All should resolve to true (connected), but connect was only called once
  assert.equal(res1, true);
  assert.equal(res2, true);
  assert.equal(res3, true);
  assert.equal(connectCalls, 1);
  assert.equal(isDatabaseConnected(mockMongoose), true);

  await disconnectDatabase(mockMongoose);
});

// ── Test 4: Successful reconnection updates reported database state ──────────
test("4. Successful reconnection updates the reported database state", async () => {
  resetConnectionState();
  let connected = false;

  const app = createApp({
    databaseConnected: () => connected,
  });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    // 1. Health check while disconnected
    const res1 = await fetch(`${baseUrl}/api/health`);
    const data1 = await res1.json();
    assert.equal(data1.database.connected, false);
    assert.equal(data1.database.status, "unavailable");

    // 2. Simulate connection restoration
    connected = true;

    // 3. Health check after reconnection
    const res2 = await fetch(`${baseUrl}/api/health`);
    const data2 = await res2.json();
    assert.equal(data2.database.connected, true);
    assert.equal(data2.database.status, "connected");
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

// ── Test 5: Database health status is accurate while disconnected ─────────────
test("5. Database health status is accurate while disconnected", async () => {
  const app = createApp({
    databaseConnected: () => false,
  });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.equal(data.database.connected, false);
    assert.equal(data.database.status, "unavailable");
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

// ── Test 6: Persistence endpoints handle unavailable database conditions ──────
test("6. Persistence endpoints correctly handle unavailable database conditions (503)", async () => {
  const app = createApp({
    databaseConnected: () => false,
  });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    // 1. POST /api/comparisons
    const cmpPost = await fetch(`${baseUrl}/api/comparisons`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Test", baseline: {}, latest: {} }),
    });
    assert.equal(cmpPost.status, 503);
    const cmpPostData = await cmpPost.json();
    assert.equal(cmpPostData.success, false);
    assert.ok(cmpPostData.error.includes("Database is unavailable"));

    // 2. GET /api/comparisons
    const cmpGet = await fetch(`${baseUrl}/api/comparisons`);
    assert.equal(cmpGet.status, 503);

    // 3. POST /api/contracts
    const contractPost = await fetch(`${baseUrl}/api/contracts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "C1", url: "https://api.example.com", baseline: {} }),
    });
    assert.equal(contractPost.status, 503);

    // 4. GET /api/suites
    const suiteGet = await fetch(`${baseUrl}/api/suites`);
    assert.equal(suiteGet.status, 503);

    // 5. POST /api/suites/:id/run
    const suiteRun = await fetch(`${baseUrl}/api/suites/s1/run`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    assert.equal(suiteRun.status, 503);

    // 6. GET /api/suites/:id/runs
    const suiteRunsGet = await fetch(`${baseUrl}/api/suites/s1/runs`);
    assert.equal(suiteRunsGet.status, 503);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

// ── Test 7: Shutdown stops pending retry activity and closes resources cleanly ─
test("7. Shutdown stops pending retry activity and closes resources cleanly", async () => {
  resetConnectionState();

  const mockMongoose = createMockMongoose({
    connectFn: async () => {
      throw new Error("Simulated failure to trigger retry schedule");
    },
  });

  // Start with a long retry delay so a retry is scheduled
  await connectDatabase({
    uri: "mongodb://fake:27017/test",
    initialDelayMs: 5000,
    maxDelayMs: 30000,
    factor: 2,
    autoRetry: true,
    mongooseInstance: mockMongoose,
  });

  // Verify retry timer is active
  assert.equal(getRetryStatus().isScheduled, true);

  // Now perform graceful shutdown
  const app = createApp({ databaseConnected: () => false });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });

  const removeListeners = setupGracefulShutdown(server);

  await stopServer(server);
  removeListeners();

  // Retry timer must be cleared, and shutdown flag set
  assert.equal(getRetryStatus().isScheduled, false);
  assert.equal(getRetryStatus().isShuttingDown, true);
  assert.equal(server.listening, false);
});

// ── Test 8: Shutdown ordering: server drains requests before database disconnects
test("8. Shutdown ordering: stops accepting requests, drains in-flight, then closes DB", async () => {
  resetConnectionState();
  const events = [];

  // Mock Mongoose to trace disconnect timing
  const mockMongoose = createMockMongoose({
    disconnectFn: async () => {
      events.push("mongo_disconnect");
      mockMongoose.connection.readyState = 0;
    },
  });
  mockMongoose.connection.readyState = 1;

  const app = createApp({ databaseConnected: () => mockMongoose.connection.readyState === 1 });

  // Add a slow endpoint that verifies DB is still connected during its execution
  app.get("/api/slow-work", async (req, res) => {
    events.push("slow_req_start");
    assert.equal(isDatabaseConnected(mockMongoose), true, "DB must be connected when request begins");
    await new Promise((r) => setTimeout(r, 60));
    assert.equal(isDatabaseConnected(mockMongoose), true, "DB must STILL be connected while request completes");
    events.push("slow_req_end");
    res.json({ success: true, processed: true });
  });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  // Wrap server.close to trace when server close starts and finishes
  const originalClose = server.close.bind(server);
  server.close = function (cb) {
    events.push("server_close_start");
    return originalClose((err) => {
      events.push("server_close_drained");
      if (cb) cb(err);
    });
  };

  // Dispatch slow in-flight request
  const inFlightPromise = fetch(`${baseUrl}/api/slow-work`).then((r) => r.json());

  // Wait a small delay so the request is actively in-flight
  await new Promise((r) => setTimeout(r, 15));

  // Trigger server shutdown while request is running
  const shutdownPromise = stopServer(server, { mongooseInstance: mockMongoose });

  // Await both the in-flight request and the shutdown
  const [inFlightResponse] = await Promise.all([inFlightPromise, shutdownPromise]);

  // Assert in-flight request succeeded
  assert.equal(inFlightResponse.success, true);
  assert.equal(inFlightResponse.processed, true);

  // Verify the exact sequence of events
  // 1. slow_req_start
  // 2. server_close_start (stop accepting new requests)
  // 3. slow_req_end (in-flight request finishes)
  // 4. server_close_drained (HTTP server finished draining)
  // 5. mongo_disconnect (MongoDB connection closed ONLY AFTER requests drained)
  assert.deepEqual(events, [
    "slow_req_start",
    "server_close_start",
    "slow_req_end",
    "server_close_drained",
    "mongo_disconnect",
  ]);

  // DB is now disconnected
  assert.equal(isDatabaseConnected(mockMongoose), false);
});

// ── Test 9: In-flight request draining and new request refusal ───────────────
test("9. In-flight request draining: in-flight finishes while new request is rejected", async () => {
  resetConnectionState();
  const app = createApp({ databaseConnected: () => true });

  app.get("/api/draining-task", async (req, res) => {
    await new Promise((r) => setTimeout(r, 50));
    res.json({ success: true, task: "finished" });
  });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  // 1. Start in-flight request
  const inFlightReq = fetch(`${baseUrl}/api/draining-task`).then((r) => r.json());
  await new Promise((r) => setTimeout(r, 10));

  // 2. Stop server (server begins draining)
  const stopPromise = stopServer(server);

  // 3. Try to initiate a NEW request after stopServer was called
  let newReqFailed = false;
  try {
    await fetch(`${baseUrl}/api/draining-task`);
  } catch {
    newReqFailed = true;
  }

  // New request must have been rejected
  assert.equal(newReqFailed, true, "New requests initiated after shutdown should be rejected");

  // In-flight request must have successfully finished
  const inFlightResult = await inFlightReq;
  assert.equal(inFlightResult.success, true);
  assert.equal(inFlightResult.task, "finished");

  await stopPromise;
});

// ── Test 10: Repeated shutdown signals are idempotent ────────────────────────
test("10. Repeated shutdown signals (SIGINT / SIGTERM) are idempotent", async () => {
  resetConnectionState();

  const app = createApp({ databaseConnected: () => false });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });

  const removeListeners = setupGracefulShutdown(server, { exitProcess: false });

  // Call stopServer concurrently 3 times directly
  await Promise.all([
    stopServer(server),
    stopServer(server),
    stopServer(server),
  ]);

  // Server is closed
  assert.equal(server.listening, false);

  // Deliver multiple signals to verify no crashes or errors
  process.emit("SIGTERM");
  process.emit("SIGTERM");
  process.emit("SIGINT");

  removeListeners();
});

// ── Test 11: Handle HTTP server close errors without masking ─────────────────
test("11. Handle HTTP server close errors without silently claiming success", async () => {
  resetConnectionState();

  const simulatedError = new Error("EIO: Socket failed to close");
  let mongoDisconnected = false;

  const mockMongoose = createMockMongoose({
    disconnectFn: async () => {
      mongoDisconnected = true;
    },
  });
  mockMongoose.connection.readyState = 1;

  // Mock server whose close method fails
  const mockServer = {
    listening: true,
    close: (cb) => {
      cb(simulatedError);
    },
  };

  // stopServer should reject with the server error, but still disconnect DB
  await assert.rejects(
    async () => {
      await stopServer(mockServer, { mongooseInstance: mockMongoose });
    },
    (err) => err.message === "EIO: Socket failed to close"
  );

  assert.equal(mongoDisconnected, true, "Database should still be disconnected on server close error");
});


