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
export const ALLOWED_BASELINE_CAPTURE_SOURCES = Object.freeze(["manual", "migration"]);

const baselineVersionSchema = new mongoose.Schema({
  endpointId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Contract",
    required: true,
    immutable: true,
  },
  version: {
    type: Number,
    required: true,
    min: 1,
    validate: {
      validator: Number.isInteger,
      message: "Baseline version must be a positive integer.",
    },
    immutable: true,
  },
  capturedUrl: {
    type: String,
    required: true,
    trim: true,
    maxlength: 2048,
    immutable: true,
  },
  body: {
    type: mongoose.Schema.Types.Mixed,
    required: true,
    immutable: true,
  },
  httpStatus: {
    type: Number,
    default: null,
    immutable: true,
  },
  contentType: {
    type: String,
    default: null,
    maxlength: 256,
    immutable: true,
  },
  capturedAt: {
    type: Date,
    required: true,
    immutable: true,
  },
  captureSource: {
    type: String,
    enum: ALLOWED_BASELINE_CAPTURE_SOURCES,
    default: "manual",
    required: true,
    immutable: true,
  },
}, {
  timestamps: { createdAt: true, updatedAt: false },
  versionKey: false,
});

// Enforces unique sequential version numbers per endpoint.
baselineVersionSchema.index({ endpointId: 1, version: 1 }, { unique: true });
// Supports descending version history retrieval per endpoint.
baselineVersionSchema.index({ endpointId: 1, version: -1 });

export const BaselineVersion = mongoose.models.BaselineVersion || mongoose.model("BaselineVersion", baselineVersionSchema);

const contractSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 140 },
  url: { type: String, required: true, trim: true, maxlength: 2048 },
  method: { type: String, enum: ALLOWED_ENDPOINT_METHODS, default: "GET" },
  normalizedUrl: { type: String, trim: true, maxlength: 2048, default: "" },
  description: { type: String, trim: true, maxlength: 500, default: "" },
  status: { type: String, enum: ALLOWED_ENDPOINT_STATUSES, default: "active" },
  // Active baseline version pointers & monotonic concurrency metadata
  activeBaselineVersionId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "BaselineVersion",
    default: null,
  },
  activeBaselineVersion: { type: Number, default: null },
  baselineVersionCounter: { type: Number, default: 0, min: 0 },
  baselineOperationRevision: { type: Number, default: 0, min: 0 },
  // Legacy compatibility snapshot synced with activeBaselineVersionId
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

export const ALLOWED_CHECK_RUN_SOURCES = Object.freeze(["live-api", "test-suite"]);
export const ALLOWED_CHECK_RUN_OPERATIONS = Object.freeze([
  "live-structural",
  "live-validation",
  "suite-endpoint",
]);
export const ALLOWED_CHECK_RUN_BASELINE_TYPES = Object.freeze([
  "versioned",
  "legacy",
  "none",
]);
export const ALLOWED_CHECK_RUN_STRUCTURAL_STATUSES = Object.freeze([
  "passed",
  "changed",
  "skipped",
  "not-run",
]);
export const ALLOWED_CHECK_RUN_VALIDATION_STATUSES = Object.freeze([
  "passed",
  "warning",
  "failed",
  "skipped",
  "not-run",
]);
export const ALLOWED_CHECK_RUN_OUTCOMES = Object.freeze([
  "passed",
  "warning",
  "failed",
  "skipped",
  "error",
]);

const checkRunSchema = new mongoose.Schema({
  endpointId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Contract",
    required: true,
    immutable: true,
  },
  endpointName: { type: String, trim: true, maxlength: 140, default: "", immutable: true },
  source: { type: String, enum: ALLOWED_CHECK_RUN_SOURCES, required: true, immutable: true },
  operation: { type: String, enum: ALLOWED_CHECK_RUN_OPERATIONS, required: true, immutable: true },
  suiteId: { type: String, default: null, immutable: true },
  suiteRunId: { type: String, default: null, immutable: true },
  responseCorrelationId: { type: String, default: null, maxlength: 128, immutable: true },
  executedAt: { type: Date, required: true, immutable: true },

  // Request & response metadata (no auth headers, cookies, or raw response body)
  method: { type: String, default: "GET", maxlength: 16, immutable: true },
  requestUrl: { type: String, required: true, maxlength: 2048, immutable: true },
  httpStatus: { type: Number, default: null, immutable: true },
  contentType: { type: String, default: null, maxlength: 256, immutable: true },
  responseTimeMs: { type: Number, default: null, immutable: true },
  bodyKind: { type: String, default: null, maxlength: 64, immutable: true },
  responseSizeBytes: { type: Number, default: null, immutable: true },

  // Point-in-time baseline reference captured at execution time
  baselineVersionId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "BaselineVersion",
    default: null,
    immutable: true,
  },
  baselineVersion: { type: Number, default: null, immutable: true },
  baselineReferenceType: {
    type: String,
    enum: ALLOWED_CHECK_RUN_BASELINE_TYPES,
    default: "none",
    required: true,
    immutable: true,
  },
  baselineCapturedUrl: { type: String, default: null, maxlength: 2048, immutable: true },

  // Structural comparison snapshot
  structuralStatus: {
    type: String,
    enum: ALLOWED_CHECK_RUN_STRUCTURAL_STATUSES,
    default: "not-run",
    required: true,
    immutable: true,
  },
  structuralChanges: { type: mongoose.Schema.Types.Mixed, default: null, immutable: true },
  structuralSummary: { type: mongoose.Schema.Types.Mixed, default: null, immutable: true },
  structuralSkipReason: { type: String, default: null, maxlength: 500, immutable: true },

  // Validation rules snapshot & result
  validationStatus: {
    type: String,
    enum: ALLOWED_CHECK_RUN_VALIDATION_STATUSES,
    default: "not-run",
    required: true,
    immutable: true,
  },
  validationConfigured: { type: Boolean, default: null, immutable: true },
  validationRulesSnapshot: { type: mongoose.Schema.Types.Mixed, default: null, immutable: true },
  validationRulesRedacted: { type: Boolean, default: false, immutable: true },
  validationIssues: { type: mongoose.Schema.Types.Mixed, default: null, immutable: true },
  validationSummary: { type: mongoose.Schema.Types.Mixed, default: null, immutable: true },
  validationSkipReason: { type: String, default: null, maxlength: 500, immutable: true },

  // Deterministic overall outcome
  outcome: { type: String, enum: ALLOWED_CHECK_RUN_OUTCOMES, required: true, immutable: true },
  reason: { type: String, default: null, maxlength: 500, immutable: true },
  requestError: { type: String, default: null, maxlength: 500, immutable: true },
  truncated: { type: Boolean, default: false, immutable: true },
}, {
  timestamps: { createdAt: true, updatedAt: false },
  versionKey: false,
});

// 1. Per-endpoint CheckRun history ordered newest-first.
checkRunSchema.index({ endpointId: 1, executedAt: -1 });
// 2. Enforces idempotent suite evidence: at most one CheckRun per endpoint per SuiteRun.
checkRunSchema.index(
  { suiteRunId: 1, endpointId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      source: "test-suite",
      suiteRunId: { $type: "string" },
    },
  },
);
// 3. Global recent CheckRuns feed in History UI.
checkRunSchema.index({ executedAt: -1 });

export const CheckRun = mongoose.models.CheckRun || mongoose.model("CheckRun", checkRunSchema);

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
