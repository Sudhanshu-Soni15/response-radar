import mongoose from "mongoose";

const comparisonSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 140 },
  baseline: { type: mongoose.Schema.Types.Mixed, required: true },
  latest: { type: mongoose.Schema.Types.Mixed, required: true },
  result: {
    changes: { type: [mongoose.Schema.Types.Mixed], required: true },
    summary: { type: mongoose.Schema.Types.Mixed, required: true },
  },
  source: { type: String, required: true, trim: true, maxlength: 60 },
}, { timestamps: true, versionKey: false });

export const Comparison = mongoose.models.Comparison || mongoose.model("Comparison", comparisonSchema);

export const ALLOWED_ENDPOINT_METHODS = Object.freeze(["GET"]);
export const ALLOWED_ENDPOINT_STATUSES = Object.freeze(["active", "archived"]);

const contractSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 140 },
  url: { type: String, required: true, trim: true, maxlength: 2048 },
  method: { type: String, enum: ALLOWED_ENDPOINT_METHODS, default: "GET" },
  normalizedUrl: { type: String, trim: true, maxlength: 2048, default: "" },
  description: { type: String, trim: true, maxlength: 500, default: "" },
  status: { type: String, enum: ALLOWED_ENDPOINT_STATUSES, default: "active" },
  baseline: { type: mongoose.Schema.Types.Mixed, default: null },
  baselineStatus: { type: Number, default: null },
  validationRules: { type: mongoose.Schema.Types.Mixed, default: null },
  lastComparisonResult: { type: mongoose.Schema.Types.Mixed, default: null },
}, { timestamps: true, versionKey: false });

// Non-unique lookup index for grouping contracts by (method, normalizedUrl).
contractSchema.index({ method: 1, normalizedUrl: 1 });

export const Contract = mongoose.models.Contract || mongoose.model("Contract", contractSchema);

const suiteSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 140 },
  description: { type: String, trim: true, maxlength: 500, default: "" },
  contractIds: { type: [String], default: [] },
}, { timestamps: true, versionKey: false });
export const Suite = mongoose.models.Suite || mongoose.model("Suite", suiteSchema);

// One SuiteRun document per execution. results[] holds one entry per endpoint.
const suiteRunSchema = new mongoose.Schema({
  suiteId: { type: String, required: true, index: true },
  suiteName: { type: String, required: true, trim: true, maxlength: 140 },
  status: { type: String, enum: ["passed", "failed", "warning", "skipped", "running"], default: "running" },
  durationMs: { type: Number, default: 0 },
  summary: {
    total: { type: Number, default: 0 },
    passed: { type: Number, default: 0 },
    failed: { type: Number, default: 0 },
    warning: { type: Number, default: 0 },
    skipped: { type: Number, default: 0 },
  },
  results: { type: [mongoose.Schema.Types.Mixed], default: [] },
}, { timestamps: true, versionKey: false });
export const SuiteRun = mongoose.models.SuiteRun || mongoose.model("SuiteRun", suiteRunSchema);

export const isDatabaseConfigured = (uri = process.env.MONGODB_URI) => Boolean(uri);
export const isDatabaseConnected = (mongooseInstance = mongoose) => mongooseInstance.connection.readyState === 1;

let retryTimer = null;
let isConnecting = false;
let connectionPromise = null;
let isShuttingDown = false;
let currentDelay = 2000;
let currentMongooseInstance = mongoose;

mongoose.connection.on("connected", () => {
  console.log("MongoDB connection established.");
});
mongoose.connection.on("disconnected", () => {
  console.warn("MongoDB disconnected. ResponseRadar is continuing in local demo mode.");
});
mongoose.connection.on("error", (error) => {
  console.warn("MongoDB connection error. ResponseRadar is continuing in local demo mode.", error?.message || error);
});

export function getRetryStatus() {
  return {
    isConnecting,
    isScheduled: retryTimer !== null,
    isShuttingDown,
    currentDelay,
  };
}

export function stopDatabaseRetry() {
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
}

export function resetConnectionState() {
  stopDatabaseRetry();
  isConnecting = false;
  connectionPromise = null;
  isShuttingDown = false;
  currentDelay = 2000;
  currentMongooseInstance = mongoose;
}

export async function connectDatabase(options = {}) {
  const {
    uri = process.env.MONGODB_URI,
    initialDelayMs = 2000,
    maxDelayMs = 30000,
    factor = 2,
    autoRetry = true,
    serverSelectionTimeoutMS = 5000,
    connectTimeoutMS = 5000,
    mongooseInstance = mongoose,
  } = options;

  if (isShuttingDown) return false;

  if (mongooseInstance) {
    currentMongooseInstance = mongooseInstance;
  }

  if (!isDatabaseConfigured(uri)) {
    console.log("MongoDB is not configured. Running in local demo mode.");
    return false;
  }

  // Already connected?
  if (mongooseInstance.connection.readyState === 1) {
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
    return true;
  }

  // If a connection attempt is already in flight, reuse its promise to prevent overlapping attempts
  if (connectionPromise !== null) {
    return connectionPromise;
  }

  // If a scheduled retry timer was waiting, clear it since an active connection attempt is starting
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }

  isConnecting = true;
  connectionPromise = (async () => {
    try {
      await mongooseInstance.connect(uri, {
        serverSelectionTimeoutMS,
        connectTimeoutMS,
      });
      console.log("MongoDB connected.");
      currentDelay = initialDelayMs;
      return true;
    } catch (error) {
      console.warn(`MongoDB initial connection failed: ${error.message}. ResponseRadar is continuing in degraded mode.`);
      if (autoRetry && !isShuttingDown) {
        const delayToUse = options.fromRetry ? currentDelay : (initialDelayMs ?? 2000);
        scheduleRetry({
          uri,
          initialDelayMs,
          maxDelayMs,
          factor,
          autoRetry,
          serverSelectionTimeoutMS,
          connectTimeoutMS,
          mongooseInstance,
          fromRetry: true,
        }, delayToUse);
      }
      return false;
    } finally {
      isConnecting = false;
      connectionPromise = null;
    }
  })();

  return connectionPromise;
}

function scheduleRetry(options, delay) {
  if (isShuttingDown || retryTimer !== null) return;
  currentDelay = Math.min(delay * options.factor, options.maxDelayMs);

  console.log(`Scheduling MongoDB reconnection attempt in ${delay}ms...`);
  retryTimer = setTimeout(async () => {
    retryTimer = null;
    if (isShuttingDown) return;
    await connectDatabase(options);
  }, delay);
}

export async function disconnectDatabase(mongooseInstance = currentMongooseInstance) {
  isShuttingDown = true;
  stopDatabaseRetry();
  const target = mongooseInstance || currentMongooseInstance || mongoose;
  if (target?.connection?.readyState !== 0) {
    try {
      await target.disconnect();
    } catch {
      // Ignore disconnect errors during shutdown
    }
  }
  isConnecting = false;
  connectionPromise = null;
}
