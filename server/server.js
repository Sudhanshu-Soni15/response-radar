import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import mongoose from "mongoose";
import { fileURLToPath } from "node:url";
import {
  ALLOWED_CHECK_RUN_OUTCOMES,
  ALLOWED_CHECK_RUN_SOURCES,
  ALLOWED_ENDPOINT_METHODS,
  ALLOWED_ENDPOINT_STATUSES,
  BaselineVersion,
  CheckRun,
  Comparison,
  Contract,
  Suite,
  SuiteRun,
  connectDatabase,
  disconnectDatabase,
  stopDatabaseRetry,
  isDatabaseConfigured,
  isDatabaseConnected,
} from "./db.js";
import {
  deriveBaselineReference,
  deriveCheckRunOutcome,
  mapStructuralStatus,
  persistSuiteCheckRuns,
  recordCheckRun,
  sanitizeRequestUrl,
  sanitizeStructuralChanges,
  sanitizeValidationIssues,
  sanitizeValidationRulesSnapshot,
  serializeCheckRun,
} from "./check-run-service.js";
import {
  BaselineServiceError,
  clearActiveBaseline,
  createBaselineVersion,
  normalizeContentType,
  normalizeHttpStatus,
  serializeBaselineVersionDetail,
  serializeBaselineVersionSummary,
} from "./baseline-service.js";
import { hasStructuredBaseline, isValidHttpUrl, normalizeEndpointUrl } from "./url-identity.js";
import { compareResponses, parseJson } from "./comparison.js";
import { executeLiveRequest } from "./live-request.js";
import { analyzePerformanceMeasurements } from "./performance-analytics.js";
import { validateResponse, generateSchema, validateRules } from "./contract-validator.js";
import { runSuite } from "./suite-runner.js";

dotenv.config({ path: fileURLToPath(new URL(".env", import.meta.url)) });

const PORT = Number(process.env.PORT) || 5000;
const validSource = (source) => typeof source === "string" && source.trim().length > 0 && source.trim().length <= 60;
const DEFAULT_FRONTEND_ORIGINS = ["http://localhost:5173", "http://127.0.0.1:5173"];

function configuredFrontendOrigins(value = process.env.FRONTEND_ORIGINS) {
  if (typeof value !== "string" || !value.trim()) return DEFAULT_FRONTEND_ORIGINS;
  return value.split(",").map((entry) => entry.trim()).filter((origin) => {
    try {
      const parsed = new URL(origin);
      return (parsed.protocol === "http:" || parsed.protocol === "https:") &&
        !parsed.username && !parsed.password && parsed.origin === origin && parsed.pathname === "/";
    } catch { return false; }
  });
}

function createLiveRequestRateLimiter({ limit = 30, windowMs = 60_000 } = {}) {
  const clients = new Map();
  return (req, res, next) => {
    const now = Date.now();
    const key = req.ip || req.socket.remoteAddress || "unknown";
    let client = clients.get(key);
    if (!client || now - client.start >= windowMs) {
      client = { start: now, count: 0 };
      clients.set(key, client);
    }
    client.count += 1;
    if (clients.size > 10_000) {
      for (const [address, entry] of clients) if (now - entry.start >= windowMs) clients.delete(address);
      if (clients.size > 10_000) clients.delete(clients.keys().next().value);
    }
    if (client.count > limit) {
      res.set("Retry-After", String(Math.max(1, Math.ceil((windowMs - (now - client.start)) / 1000))));
      return res.status(429).json({ success: false, error: "Too many live API requests. Please retry shortly." });
    }
    return next();
  };
}

function performanceHistoryPipeline({ contractId, suiteId, limit, includeIncomplete = false }) {
  const suiteMatch = suiteId ? [{ $match: { suiteId } }] : [];
  const resultMatch = {
    ...(!includeIncomplete ? { "results.responseTimeMs": { $type: "number", $gte: 0 } } : {}),
    ...(contractId ? { "results.contractId": contractId } : {}),
  };
  return [
    ...suiteMatch,
    { $unwind: { path: "$results", includeArrayIndex: "resultIndex" } },
    ...(Object.keys(resultMatch).length ? [{ $match: resultMatch }] : []),
    { $project: {
      _id: 0,
      runId: { $toString: "$_id" },
      resultIndex: 1,
      timestamp: { $convert: {
        input: { $ifNull: ["$results.finishedAt", { $ifNull: ["$results.startedAt", "$createdAt"] }] },
        to: "date", onError: null, onNull: null,
      } },
      responseTimeMs: { $ifNull: ["$results.responseTimeMs", null] },
      contractId: { $ifNull: ["$results.contractId", null] },
      contractName: { $ifNull: ["$results.contractName", null] },
      url: { $ifNull: ["$results.url", null] },
      suiteId: 1,
      suiteName: { $ifNull: ["$suiteName", null] },
      httpStatus: { $ifNull: ["$results.httpStatus", null] },
      outcome: { $ifNull: ["$results.status", null] },
      requestStatus: { $ifNull: ["$results.requestStatus", null] },
    } },
    { $sort: { timestamp: -1, suiteId: 1, runId: 1, resultIndex: 1 } },
    { $project: {
      timestamp: 1, responseTimeMs: 1, contractId: 1, contractName: 1,
      url: 1, suiteId: 1, suiteName: 1, httpStatus: 1, outcome: 1, requestStatus: 1,
    } },
    { $limit: limit },
  ];
}

export function parseComparisonPayload(body) {
  const { baseline, latest, name = "Untitled comparison", source = "API comparison", validationRules = null } = body ?? {};
  if (baseline === undefined || latest === undefined) throw new Error("Both baseline and latest JSON responses are required.");
  const baselineJson = parseJson(baseline, "Baseline response");
  const latestJson = parseJson(latest, "Latest response");
  if (baselineJson === null || latestJson === null || typeof baselineJson !== "object" || typeof latestJson !== "object") throw new Error("Responses must be JSON objects or arrays.");
  if (typeof name !== "string" || name.trim().length === 0 || name.trim().length > 140) throw new Error("Comparison name must be between 1 and 140 characters.");
  if (!validSource(source)) throw new Error("Comparison source must be between 1 and 60 characters.");

  const check = validateRules(validationRules);
  if (!check.valid) {
    throw new Error(`Invalid validationRules: ${check.errors.join(" ")}`);
  }

  return {
    name: name.trim(),
    source: source.trim(),
    baseline: baselineJson,
    latest: latestJson,
    validationRules: Array.isArray(validationRules) ? validationRules : null,
  };
}

const serializeComparison = (item) => ({
  id: String(item._id), name: item.name, baseline: item.baseline, latest: item.latest,
  result: item.result, source: item.source, timestamp: item.createdAt,
});

function validateEndpointMetadata({ method, description, status } = {}) {
  const result = {};
  if (method !== undefined) {
    if (typeof method !== "string" || !ALLOWED_ENDPOINT_METHODS.includes(method.trim().toUpperCase())) {
      throw new Error(`Unsupported HTTP method "${String(method)}". Only GET is currently supported.`);
    }
    if (method.trim() !== method.trim().toUpperCase()) {
      result.method = method.trim().toUpperCase();
    } else {
      result.method = method.trim();
    }
  }
  if (description !== undefined) {
    if (typeof description !== "string") {
      throw new Error("Endpoint description must be a string.");
    }
    const trimmed = description.trim();
    if (trimmed.length > 500) {
      throw new Error("Endpoint description must be 500 characters or fewer.");
    }
    result.description = trimmed;
  }
  if (status !== undefined) {
    if (typeof status !== "string" || !ALLOWED_ENDPOINT_STATUSES.includes(status.trim())) {
      throw new Error(`Invalid endpoint status "${String(status)}". Allowed: ${ALLOWED_ENDPOINT_STATUSES.join(", ")}.`);
    }
    result.status = status.trim();
  }
  return result;
}

const serializeContract = (item) => {
  const id = String(item._id);
  const baseline = item.baseline === undefined ? null : item.baseline;
  const hasBaseline = hasStructuredBaseline(baseline);
  return {
    id,
    endpointId: id,
    name: item.name,
    url: item.url,
    method: item.method || "GET",
    normalizedUrl: item.normalizedUrl || normalizeEndpointUrl(item.url),
    description: typeof item.description === "string" ? item.description : "",
    status: item.status || "active",
    hasBaseline,
    activeBaselineVersionId: item.activeBaselineVersionId ? String(item.activeBaselineVersionId) : null,
    activeBaselineVersion: typeof item.activeBaselineVersion === "number" ? item.activeBaselineVersion : null,
    baselineVersionCounter: typeof item.baselineVersionCounter === "number" ? item.baselineVersionCounter : 0,
    baseline,
    baselineStatus: hasBaseline ? (item.baselineStatus ?? null) : null,
    validationRules: item.validationRules ?? null,
    lastComparisonResult: item.lastComparisonResult ?? null,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
};

export function createApp({ model = Comparison, contractModel = Contract, baselineVersionModel = BaselineVersion, checkRunModel = CheckRun, suiteModel = Suite, suiteRunModel = SuiteRun, databaseConnected = isDatabaseConnected, performLiveRequest = executeLiveRequest, allowedOrigins = configuredFrontendOrigins(), liveRequestRateLimit = 30, liveRequestRateWindowMs = 60_000 } = {}) {
  const app = express();
  app.use(cors({ origin: allowedOrigins }));
  app.use(express.json({ limit: "1mb" }));
  const liveRequestLimiter = createLiveRequestRateLimiter({ limit: liveRequestRateLimit, windowMs: liveRequestRateWindowMs });

  app.get("/api/health", (req, res) => {
    const databaseConnectedNow = databaseConnected();
    res.json({
      success: true, app: "ResponseRadar", message: "Backend is running successfully",
      database: { configured: isDatabaseConfigured(), connected: databaseConnectedNow, status: databaseConnectedNow ? "connected" : "unavailable" },
    });
  });

  app.post("/api/compare", (req, res) => {
    try {
      const payload = parseComparisonPayload({ ...req.body, name: req.body?.name || "Comparison", source: req.body?.source || "API comparison" });
      const result = compareResponses(payload.baseline, payload.latest, payload.validationRules);
      return res.json({ success: true, ...result });
    } catch (error) { return res.status(400).json({ success: false, error: error.message }); }
  });

  app.post("/api/live-request", liveRequestLimiter, async (req, res) => {
    const { url } = req.body ?? {};
    if (!url || typeof url !== "string" || url.trim().length === 0) return res.status(400).json({ success: false, error: "A valid URL is required." });
    try { const result = await performLiveRequest(url.trim()); return res.json({ success: true, ...result }); }
    catch (error) { return res.status(400).json({ success: false, error: error.message }); }
  });

  app.get("/api/comparisons", async (req, res) => {
    if (!databaseConnected()) return res.status(503).json({ success: false, error: "Database is unavailable. Local history remains available in your browser." });
    try {
      const comparisons = await model.find({}).sort({ createdAt: -1 }).limit(100).lean();
      return res.json({ success: true, comparisons: comparisons.map(serializeComparison) });
    } catch { return res.status(500).json({ success: false, error: "Saved comparisons could not be retrieved." }); }
  });

  app.post("/api/comparisons", async (req, res) => {
    if (!databaseConnected()) return res.status(503).json({ success: false, error: "Database is unavailable. This comparison was not saved to Atlas." });
    const rawEndpointId = req.body?.endpointId;
    if (rawEndpointId !== undefined && rawEndpointId !== null && String(rawEndpointId).startsWith("local-")) {
      return res.status(400).json({ success: false, error: "Local endpoint IDs cannot be persisted to Atlas CheckRun history." });
    }
    try {
      const payload = parseComparisonPayload(req.body);
      let linkedContract = null;
      if (rawEndpointId !== undefined && rawEndpointId !== null && String(rawEndpointId).trim() !== "") {
        linkedContract = await contractModel.findById(String(rawEndpointId).trim()).lean();
        if (!linkedContract) return res.status(404).json({ success: false, error: "Contract not found." });
        if (req.body?.requestUrl !== undefined && req.body?.requestUrl !== null) {
          if (!isValidHttpUrl(req.body.requestUrl) || normalizeEndpointUrl(req.body.requestUrl) !== normalizeEndpointUrl(linkedContract.url)) {
            return res.status(400).json({ success: false, error: "Request URL does not match this endpoint's registered URL." });
          }
        }
      }

      const baselineRef = linkedContract
        ? deriveBaselineReference(linkedContract, { usedBaseline: true })
        : null;
      const result = compareResponses(payload.baseline, payload.latest, payload.validationRules);
      const comparison = await model.create({
        name: payload.name,
        source: payload.source,
        baseline: payload.baseline,
        latest: payload.latest,
        result,
      });

      let checkRun = null;
      let checkRunError = null;
      if (linkedContract) {
        try {
          const hasServerBaseline = hasStructuredBaseline(linkedContract.baseline);
          const authoritativeStruct = hasServerBaseline
            ? compareResponses(linkedContract.baseline, payload.latest, payload.validationRules)
            : null;
          const structuralStatus = mapStructuralStatus(authoritativeStruct, hasServerBaseline);
          const structInfo = sanitizeStructuralChanges(authoritativeStruct);
          const httpStatus = req.body?.httpStatus !== undefined ? normalizeHttpStatus(req.body.httpStatus) : null;
          const contentType = req.body?.contentType !== undefined ? normalizeContentType(req.body.contentType) : null;
          const responseTimeMs = typeof req.body?.responseTimeMs === "number" && Number.isFinite(req.body.responseTimeMs) && req.body.responseTimeMs >= 0
            ? req.body.responseTimeMs
            : null;
          const responseSizeBytes = typeof req.body?.responseSizeBytes === "number" && Number.isFinite(req.body.responseSizeBytes) && req.body.responseSizeBytes >= 0
            ? req.body.responseSizeBytes
            : null;
          const bodyKind = typeof req.body?.bodyKind === "string" ? req.body.bodyKind.slice(0, 64) : "structured-json";
          const responseCorrelationId = req.body?.responseId !== undefined && req.body?.responseId !== null
            ? String(req.body.responseId).slice(0, 128)
            : null;
          const outcome = deriveCheckRunOutcome({
            endpointStatus: "active",
            httpStatus,
            structuralStatus,
            structuralSummary: structInfo.structuralSummary,
            validationStatus: "not-run",
          });
          const rulesInfo = sanitizeValidationRulesSnapshot(payload.validationRules);
          const { doc } = await recordCheckRun({
            checkRunModel,
            data: {
              endpointId: linkedContract._id,
              endpointName: linkedContract.name || "",
              source: "live-api",
              operation: "live-structural",
              suiteId: null,
              suiteRunId: null,
              responseCorrelationId,
              executedAt: new Date(),
              method: linkedContract.method || "GET",
              requestUrl: sanitizeRequestUrl(req.body?.requestUrl || linkedContract.url),
              httpStatus,
              contentType,
              responseTimeMs,
              bodyKind,
              responseSizeBytes,
              ...baselineRef,
              structuralStatus,
              structuralChanges: structInfo.structuralChanges,
              structuralSummary: structInfo.structuralSummary,
              structuralSkipReason: hasServerBaseline ? null : "No approved baseline exists for this endpoint.",
              validationStatus: "not-run",
              validationConfigured: null,
              validationRulesSnapshot: rulesInfo.rules,
              validationRulesRedacted: rulesInfo.redacted,
              validationIssues: null,
              validationSummary: null,
              validationSkipReason: null,
              outcome,
              reason: hasServerBaseline ? null : "No approved baseline exists for this endpoint.",
              requestError: null,
              truncated: Boolean(structInfo.truncated || rulesInfo.truncated),
            },
          });
          checkRun = serializeCheckRun(doc);
        } catch (err) {
          checkRunError = err?.message || "CheckRun evidence could not be saved.";
        }
      }

      return res.status(201).json({
        success: true,
        comparison: serializeComparison(comparison),
        ...(checkRun ? { checkRun } : {}),
        ...(checkRunError ? { checkRunError } : {}),
      });
    } catch (error) {
      if (error instanceof BaselineServiceError) return res.status(error.statusCode).json({ success: false, error: error.message });
      if (error.name === "CastError") return res.status(400).json({ success: false, error: "Invalid endpoint ID." });
      return res.status(400).json({ success: false, error: error.message || "Comparison could not be saved." });
    }
  });

  app.delete("/api/comparisons", async (req, res) => {
    if (!databaseConnected()) return res.status(503).json({ success: false, error: "Database is unavailable. Atlas history was not changed." });
    try { const deleted = await model.deleteMany({}); return res.json({ success: true, deletedCount: deleted.deletedCount }); }
    catch { return res.status(500).json({ success: false, error: "Saved comparisons could not be cleared." }); }
  });

  app.get("/api/contracts", async (req, res) => {
    if (!databaseConnected()) return res.status(503).json({ success: false, error: "Database is unavailable." });
    const rawStatus = req.query?.status;
    const query = {};
    if (rawStatus !== undefined) {
      if (typeof rawStatus !== "string" || !ALLOWED_ENDPOINT_STATUSES.includes(rawStatus.trim())) {
        return res.status(400).json({ success: false, error: `Invalid status filter "${String(rawStatus)}". Allowed: ${ALLOWED_ENDPOINT_STATUSES.join(", ")}.` });
      }
      query.status = rawStatus.trim();
    }
    try {
      const items = await contractModel.find(query).sort({ updatedAt: -1 }).lean();
      const contracts = items.map(serializeContract);
      return res.json({ success: true, contracts, total: contracts.length });
    } catch { return res.status(500).json({ success: false, error: "Contracts could not be retrieved." }); }
  });

  app.post("/api/contracts", async (req, res) => {
    if (!databaseConnected()) return res.status(503).json({ success: false, error: "Database is unavailable." });
    const { name, url, baseline, baselineStatus, validationRules, method, description, status } = req.body ?? {};
    if (typeof name !== "string" || !name.trim() || typeof url !== "string" || !url.trim()) {
      return res.status(400).json({ success: false, error: "Name and URL are required." });
    }
    let metadata;
    try {
      metadata = validateEndpointMetadata({ method, description, status });
    } catch (error) {
      return res.status(400).json({ success: false, error: error.message });
    }
    if (baseline !== undefined && baseline !== null && !hasStructuredBaseline(baseline)) {
      return res.status(400).json({ success: false, error: "Baseline must be a JSON object or array." });
    }
    if (validationRules !== undefined && validationRules !== null) {
      const check = validateRules(validationRules);
      if (!check.valid) return res.status(400).json({ success: false, error: `Invalid validationRules: ${check.errors.join(" ")}` });
    }
    const trimmedUrl = url.trim();
    const hasApprovedBaseline = hasStructuredBaseline(baseline);
    let cleanBaselineStatus = null;
    let cleanContentType = null;
    if (hasApprovedBaseline) {
      if (!isValidHttpUrl(trimmedUrl)) {
        return res.status(400).json({ success: false, error: "A valid http:// or https:// URL is required to approve a baseline." });
      }
      try {
        cleanBaselineStatus = normalizeHttpStatus(baselineStatus);
        cleanContentType = normalizeContentType(req.body?.contentType);
      } catch (error) {
        return res.status(error.statusCode || 400).json({ success: false, error: error.message });
      }
    }
    try {
      const contract = await contractModel.create({
        name: name.trim(),
        url: trimmedUrl,
        method: metadata.method ?? "GET",
        normalizedUrl: normalizeEndpointUrl(trimmedUrl),
        description: metadata.description ?? "",
        status: metadata.status ?? "active",
        activeBaselineVersionId: null,
        activeBaselineVersion: null,
        baselineVersionCounter: 0,
        baselineOperationRevision: 0,
        baseline: null,
        baselineStatus: null,
        validationRules: validationRules ?? null,
      });
      if (!hasApprovedBaseline) {
        return res.status(201).json({ success: true, contract: serializeContract(contract) });
      }
      const outcome = await createBaselineVersion({
        contractModel,
        baselineVersionModel,
        endpointId: contract._id,
        body: baseline,
        capturedUrl: trimmedUrl,
        httpStatus: cleanBaselineStatus,
        contentType: cleanContentType,
        captureSource: "manual",
      });
      return res.status(201).json({
        success: true,
        contract: serializeContract(outcome.contract),
        version: serializeBaselineVersionSummary(
          outcome.version,
          outcome.contract?.activeBaselineVersionId,
        ),
      });
    } catch (error) {
      const code = error instanceof BaselineServiceError ? error.statusCode : 400;
      return res.status(code).json({ success: false, error: error.message || "Contract could not be created." });
    }
  });

  app.get("/api/contracts/:id/baselines", async (req, res) => {
    if (!databaseConnected()) return res.status(503).json({ success: false, error: "Database is unavailable." });
    try {
      const contract = await contractModel.findById(req.params.id).lean();
      if (!contract) return res.status(404).json({ success: false, error: "Contract not found." });
      const versions = await baselineVersionModel.find({ endpointId: contract._id }).sort({ version: -1 }).lean();
      const activeId = contract.activeBaselineVersionId ? String(contract.activeBaselineVersionId) : null;
      return res.json({
        success: true,
        endpointId: String(contract._id),
        activeBaselineVersionId: activeId,
        activeBaselineVersion: typeof contract.activeBaselineVersion === "number" ? contract.activeBaselineVersion : null,
        baselineVersionCounter: typeof contract.baselineVersionCounter === "number" ? contract.baselineVersionCounter : 0,
        total: versions.length,
        versions: versions.map((doc) => serializeBaselineVersionSummary(doc, activeId)),
      });
    } catch (error) {
      return res.status(error.name === "CastError" ? 400 : 500).json({
        success: false,
        error: error.name === "CastError" ? "Invalid contract ID." : "Baseline history could not be retrieved.",
      });
    }
  });

  app.get("/api/contracts/:id/baselines/:versionId", async (req, res) => {
    if (!databaseConnected()) return res.status(503).json({ success: false, error: "Database is unavailable." });
    try {
      const contract = await contractModel.findById(req.params.id).lean();
      if (!contract) return res.status(404).json({ success: false, error: "Contract not found." });
      const doc = await baselineVersionModel.findOne({ _id: req.params.versionId, endpointId: contract._id }).lean();
      if (!doc) return res.status(404).json({ success: false, error: "Baseline version not found for this endpoint." });
      return res.json({
        success: true,
        version: serializeBaselineVersionDetail(doc, contract.activeBaselineVersionId),
      });
    } catch (error) {
      return res.status(error.name === "CastError" ? 400 : 500).json({
        success: false,
        error: error.name === "CastError" ? "Invalid endpoint or baseline version ID." : "Baseline version could not be retrieved.",
      });
    }
  });

  app.post("/api/contracts/:id/baselines", async (req, res) => {
    if (!databaseConnected()) return res.status(503).json({ success: false, error: "Database is unavailable." });
    const { body, capturedUrl, httpStatus = null, contentType = null } = req.body ?? {};
    if (body === undefined) {
      return res.status(400).json({ success: false, error: "Baseline body is required." });
    }
    if (typeof capturedUrl !== "string" || !capturedUrl.trim()) {
      return res.status(400).json({ success: false, error: "capturedUrl is required." });
    }
    try {
      const outcome = await createBaselineVersion({
        contractModel,
        baselineVersionModel,
        endpointId: req.params.id,
        body,
        capturedUrl,
        httpStatus,
        contentType,
        captureSource: "manual",
      });
      const versionSummary = serializeBaselineVersionSummary(
        outcome.version,
        outcome.contract?.activeBaselineVersionId,
      );
      if (outcome.stale) {
        return res.status(409).json({
          success: false,
          stale: true,
          error: "A newer baseline operation superseded this approval. The snapshot was saved in history but was not activated.",
          version: versionSummary,
          contract: serializeContract(outcome.contract),
        });
      }
      return res.status(201).json({
        success: true,
        version: versionSummary,
        contract: serializeContract(outcome.contract),
      });
    } catch (error) {
      if (error instanceof BaselineServiceError) {
        return res.status(error.statusCode).json({ success: false, error: error.message });
      }
      if (error.name === "CastError") {
        return res.status(400).json({ success: false, error: "Invalid contract ID." });
      }
      return res.status(500).json({ success: false, error: "Baseline version could not be created." });
    }
  });

  app.put("/api/contracts/:id", async (req, res) => {
    if (!databaseConnected()) return res.status(503).json({ success: false, error: "Database is unavailable." });
    try {
      const update = {};
      const metadata = validateEndpointMetadata({
        method: req.body?.method,
        description: req.body?.description,
        status: req.body?.status,
      });
      Object.assign(update, metadata);
      if (req.body?.name) update.name = req.body.name;
      if (req.body?.validationRules !== undefined) {
        const check = validateRules(req.body.validationRules);
        if (!check.valid) return res.status(400).json({ success: false, error: `Invalid validationRules: ${check.errors.join(" ")}` });
        update.validationRules = req.body.validationRules;
      }
      if (req.body?.lastComparisonResult !== undefined) update.lastComparisonResult = req.body.lastComparisonResult;

      // Explicit baseline clear: preserve all BaselineVersion records and counter.
      if (req.body?.baseline === null) {
        const cleared = await clearActiveBaseline({
          contractModel,
          endpointId: req.params.id,
          otherUpdates: update,
        });
        return res.json({ success: true, contract: serializeContract(cleared) });
      }

      // Structured baseline supplied via legacy PUT: route through shared versioning service.
      if (req.body?.baseline !== undefined) {
        if (!hasStructuredBaseline(req.body.baseline)) {
          return res.status(400).json({ success: false, error: "Baseline must be a JSON object or array." });
        }
        const existingContract = await contractModel.findById(req.params.id).lean();
        if (!existingContract) return res.status(404).json({ success: false, error: "Contract not found." });

        const capturedUrl = req.body?.capturedUrl !== undefined ? req.body.capturedUrl : existingContract.url;
        if (!isValidHttpUrl(capturedUrl) || normalizeEndpointUrl(capturedUrl) !== normalizeEndpointUrl(existingContract.url)) {
          return res.status(400).json({ success: false, error: "Captured URL does not match this endpoint's registered URL." });
        }
        const cleanStatus = normalizeHttpStatus(
          req.body?.baselineStatus !== undefined
            ? req.body.baselineStatus
            : (existingContract.baselineStatus ?? null),
        );
        const cleanContentType = normalizeContentType(req.body?.contentType ?? null);

        const outcome = await createBaselineVersion({
          contractModel,
          baselineVersionModel,
          endpointId: existingContract._id,
          body: req.body.baseline,
          capturedUrl,
          httpStatus: cleanStatus,
          contentType: cleanContentType,
          captureSource: "manual",
          otherUpdates: update,
        });
        const versionSummary = serializeBaselineVersionSummary(
          outcome.version,
          outcome.contract?.activeBaselineVersionId,
        );
        if (outcome.stale) {
          return res.status(409).json({
            success: false,
            stale: true,
            error: "A newer baseline operation superseded this approval. The snapshot was saved in history but was not activated.",
            version: versionSummary,
            contract: serializeContract(outcome.contract),
          });
        }
        return res.json({
          success: true,
          contract: serializeContract(outcome.contract),
          version: versionSummary,
        });
      }

      if (req.body?.baselineStatus !== undefined) update.baselineStatus = req.body.baselineStatus;
      const contract = await contractModel.findByIdAndUpdate(req.params.id, update, { new: true, runValidators: true }).lean();
      if (!contract) return res.status(404).json({ success: false, error: "Contract not found." });
      return res.json({ success: true, contract: serializeContract(contract) });
    } catch (error) {
      if (error instanceof BaselineServiceError) {
        return res.status(error.statusCode).json({ success: false, error: error.message });
      }
      if (error.name === "CastError") return res.status(400).json({ success: false, error: "Invalid contract ID." });
      if (error.message && /Unsupported HTTP method|Endpoint description|Invalid endpoint status/.test(error.message)) {
        return res.status(400).json({ success: false, error: error.message });
      }
      return res.status(500).json({ success: false, error: "Contract could not be updated." });
    }
  });

  function evaluateContractValidation(response, rawRules, { rulesLabel = "validationRules", emptyMessage = "No validation rules are configured." } = {}) {
    if (response === null || typeof response !== "object") {
      return {
        httpStatus: 400,
        payload: { success: false, error: "Response payload must be a JSON object or array." },
      };
    }
    if (rawRules === null || rawRules === undefined || (Array.isArray(rawRules) && rawRules.length === 0)) {
      return {
        httpStatus: 200,
        payload: {
          success: true,
          status: "skipped",
          configured: false,
          passed: null,
          message: emptyMessage,
          issues: [],
          summary: { total: 0, passed: 0, failed: 0, errors: 0, warnings: 0 },
        },
      };
    }
    const rulesCheck = validateRules(rawRules);
    if (!rulesCheck.valid) {
      return {
        httpStatus: 400,
        payload: { success: false, error: `Invalid ${rulesLabel}: ${rulesCheck.errors.join(" ")}` },
      };
    }
    const result = validateResponse(response, rawRules);
    const status = !result.passed ? "failed" : result.summary.warnings > 0 ? "warning" : "passed";
    return {
      httpStatus: 200,
      payload: {
        success: true,
        status,
        configured: true,
        ...result,
      },
    };
  }

  app.post("/api/contracts/:id/validate", async (req, res) => {
    if (!databaseConnected()) return res.status(503).json({ success: false, error: "Database is unavailable." });
    if (String(req.params.id).startsWith("local-")) {
      return res.status(400).json({ success: false, error: "Local endpoint IDs cannot be validated via Atlas CheckRun routes." });
    }
    const { response, rules: suppliedRules } = req.body ?? {};
    if (response === undefined) return res.status(400).json({ success: false, error: "A response payload is required." });
    try {
      const contract = await contractModel.findById(req.params.id).lean();
      if (!contract) return res.status(404).json({ success: false, error: "Contract not found." });
      if (req.body?.requestUrl !== undefined && req.body?.requestUrl !== null) {
        if (!isValidHttpUrl(req.body.requestUrl) || normalizeEndpointUrl(req.body.requestUrl) !== normalizeEndpointUrl(contract.url)) {
          return res.status(400).json({ success: false, error: "Request URL does not match this endpoint's registered URL." });
        }
      }
      const rulesToEvaluate = suppliedRules !== undefined ? suppliedRules : contract.validationRules;
      const { httpStatus: evalHttpStatus, payload } = evaluateContractValidation(response, rulesToEvaluate, {
        rulesLabel: "validationRules",
        emptyMessage: "No validation rules are configured for this endpoint.",
      });
      if (evalHttpStatus !== 200) {
        return res.status(evalHttpStatus).json(payload);
      }

      let checkRun = null;
      let checkRunError = null;
      try {
        const rulesInfo = sanitizeValidationRulesSnapshot(rulesToEvaluate);
        const valInfo = sanitizeValidationIssues(payload);
        const targetHttpStatus = req.body?.httpStatus !== undefined ? normalizeHttpStatus(req.body.httpStatus) : null;
        const contentType = req.body?.contentType !== undefined ? normalizeContentType(req.body.contentType) : null;
        const responseTimeMs = typeof req.body?.responseTimeMs === "number" && Number.isFinite(req.body.responseTimeMs) && req.body.responseTimeMs >= 0
          ? req.body.responseTimeMs
          : null;
        const responseSizeBytes = typeof req.body?.responseSizeBytes === "number" && Number.isFinite(req.body.responseSizeBytes) && req.body.responseSizeBytes >= 0
          ? req.body.responseSizeBytes
          : null;
        const bodyKind = typeof req.body?.bodyKind === "string" ? req.body.bodyKind.slice(0, 64) : "structured-json";
        const responseCorrelationId = req.body?.responseId !== undefined && req.body?.responseId !== null
          ? String(req.body.responseId).slice(0, 128)
          : null;
        const validationStatus = payload.status || "skipped";
        const outcome = deriveCheckRunOutcome({
          endpointStatus: "active",
          httpStatus: targetHttpStatus,
          structuralStatus: "not-run",
          validationStatus,
        });
        const { doc } = await recordCheckRun({
          checkRunModel,
          data: {
            endpointId: contract._id,
            endpointName: contract.name || "",
            source: "live-api",
            operation: "live-validation",
            suiteId: null,
            suiteRunId: null,
            responseCorrelationId,
            executedAt: new Date(),
            method: contract.method || "GET",
            requestUrl: sanitizeRequestUrl(req.body?.requestUrl || contract.url),
            httpStatus: targetHttpStatus,
            contentType,
            responseTimeMs,
            bodyKind,
            responseSizeBytes,
            baselineVersionId: null,
            baselineVersion: null,
            baselineReferenceType: "none",
            baselineCapturedUrl: null,
            structuralStatus: "not-run",
            structuralChanges: null,
            structuralSummary: null,
            structuralSkipReason: null,
            validationStatus,
            validationConfigured: Boolean(payload.configured),
            validationRulesSnapshot: rulesInfo.rules,
            validationRulesRedacted: rulesInfo.redacted,
            validationIssues: valInfo.validationIssues,
            validationSummary: valInfo.validationSummary,
            validationSkipReason: payload.configured ? null : (payload.message || "No validation rules are configured for this endpoint."),
            outcome,
            reason: payload.configured ? null : (payload.message || "No validation rules are configured for this endpoint."),
            requestError: null,
            truncated: Boolean(rulesInfo.truncated || valInfo.truncated),
          },
        });
        checkRun = serializeCheckRun(doc);
      } catch (err) {
        checkRunError = err?.message || "CheckRun evidence could not be saved.";
      }

      return res.json({
        contractName: contract.name,
        ...payload,
        ...(checkRun ? { checkRun } : {}),
        ...(checkRunError ? { checkRunError } : {}),
      });
    } catch (error) {
      if (error instanceof BaselineServiceError) return res.status(error.statusCode).json({ success: false, error: error.message });
      return res.status(error.name === "CastError" ? 400 : 500).json({ success: false, error: error.name === "CastError" ? "Invalid contract ID." : "Validation could not be completed." });
    }
  });

  app.post("/api/validate", (req, res) => {
    // Stateless validation — no DB required. Useful for local fallback.
    const { response, rules } = req.body ?? {};
    if (response === undefined) return res.status(400).json({ success: false, error: "A response payload is required." });
    try {
      const { httpStatus, payload } = evaluateContractValidation(response, rules, {
        rulesLabel: "rules",
        emptyMessage: "No validation rules are configured.",
      });
      return res.status(httpStatus).json(payload);
    } catch (error) { return res.status(400).json({ success: false, error: error.message || "Validation failed." }); }
  });

  app.post("/api/generate-schema", (req, res) => {
    const { sample } = req.body ?? {};
    if (sample === undefined) return res.status(400).json({ success: false, error: "A sample JSON value is required." });
    try {
      const rules = generateSchema(sample);
      return res.json({ success: true, rules });
    } catch (error) { return res.status(400).json({ success: false, error: error.message || "Schema generation failed." }); }
  });

  app.delete("/api/contracts/:id", async (req, res) => {
    if (!databaseConnected()) return res.status(503).json({ success: false, error: "Database is unavailable." });
    try {
      const result = await contractModel.findByIdAndDelete(req.params.id);
      if (!result) return res.status(404).json({ success: false, error: "Contract not found." });
      return res.json({ success: true });
    } catch (error) { return res.status(error.name === "CastError" ? 400 : 500).json({ success: false, error: error.name === "CastError" ? "Invalid contract ID." : "Contract could not be deleted." }); }
  });

  app.use((error, req, res, next) => {
    if (error instanceof SyntaxError && "body" in error) return res.status(400).json({ success: false, error: "Request body contains invalid JSON." });
    return next(error);
  });

  // ── Suite CRUD ───────────────────────────────────────────────────────────
  const dbGuard = (res) => res.status(503).json({ success: false, error: "Database is unavailable." });
  const castGuard = (error, res) => res.status(error.name === "CastError" ? 400 : 500)
    .json({ success: false, error: error.name === "CastError" ? "Invalid ID." : "Operation failed." });

  const serializeSuite = (s) => ({
    id: String(s._id), name: s.name, description: s.description || "",
    contractIds: s.contractIds || [],
    createdAt: s.createdAt, updatedAt: s.updatedAt,
  });
  const serializeRun = (r) => ({
    id: String(r._id), suiteId: r.suiteId, suiteName: r.suiteName,
    status: r.status, durationMs: r.durationMs, summary: r.summary,
    results: r.results, createdAt: r.createdAt,
  });

  app.get("/api/performance/history", async (req, res) => {
    if (!databaseConnected()) return dbGuard(res);
    const { contractId, suiteId } = req.query;
    if ([contractId, suiteId].some((value) => value !== undefined &&
      (typeof value !== "string" || !value.trim() || value.trim().length > 128))) {
      return res.status(400).json({ success: false, error: "Contract and suite filters must be non-empty IDs of at most 128 characters." });
    }
    const rawLimit = req.query.limit;
    let limit = 100;
    if (rawLimit !== undefined) {
      if (typeof rawLimit !== "string" || !/^\d+$/.test(rawLimit)) {
        return res.status(400).json({ success: false, error: "Limit must be an integer between 1 and 500." });
      }
      limit = Number(rawLimit);
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > 500) {
        return res.status(400).json({ success: false, error: "Limit must be an integer between 1 and 500." });
      }
    }

    try {
      const measurements = await suiteRunModel.aggregate(performanceHistoryPipeline({
        contractId: contractId?.trim(), suiteId: suiteId?.trim(), limit,
      }));
      return res.json({ success: true, measurements });
    } catch (error) { return castGuard(error, res); }
  });

  app.get("/api/performance/analytics", async (req, res) => {
    if (!databaseConnected()) return dbGuard(res);
    const { contractId, suiteId } = req.query;
    if ([contractId, suiteId].some((value) => value !== undefined &&
      (typeof value !== "string" || !value.trim() || value.trim().length > 128))) {
      return res.status(400).json({ success: false, error: "Contract and suite filters must be non-empty IDs of at most 128 characters." });
    }
    const parseInteger = (name, raw, fallback, min, max) => {
      if (raw === undefined) return fallback;
      if (typeof raw !== "string" || !/^\d+$/.test(raw)) throw new Error(`${name} must be an integer between ${min} and ${max}.`);
      const parsed = Number(raw);
      if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) throw new Error(`${name} must be an integer between ${min} and ${max}.`);
      return parsed;
    };
    let limit;
    let slowThresholdMs;
    let regressionPercent;
    try {
      limit = parseInteger("Limit", req.query.limit, 100, 1, 500);
      slowThresholdMs = parseInteger("slowThresholdMs", req.query.slowThresholdMs, 1000, 1, 60_000);
      regressionPercent = parseInteger("regressionPercent", req.query.regressionPercent, 50, 1, 1000);
    } catch (error) {
      return res.status(400).json({ success: false, error: error.message });
    }

    try {
      const measurements = await suiteRunModel.aggregate(performanceHistoryPipeline({
        contractId: contractId?.trim(), suiteId: suiteId?.trim(), limit, includeIncomplete: true,
      }));
      return res.json({
        success: true,
        ...analyzePerformanceMeasurements(measurements, { limit, slowThresholdMs, regressionPercent }),
      });
    } catch (error) { return castGuard(error, res); }
  });

  app.get("/api/suites", async (req, res) => {
    if (!databaseConnected()) return dbGuard(res);
    try {
      const suites = await suiteModel.find({}).sort({ updatedAt: -1 }).limit(50).lean();
      return res.json({ success: true, suites: suites.map(serializeSuite) });
    } catch { return res.status(500).json({ success: false, error: "Suites could not be retrieved." }); }
  });

  async function findArchivedContractsByIds(ids) {
    const validIds = [...new Set((ids || []).map(String))].filter((id) => mongoose.isValidObjectId(id));
    if (validIds.length === 0) return [];
    const query = contractModel.find({ _id: { $in: validIds } });
    const docs = typeof query?.lean === "function" ? await query.lean() : await query;
    return (Array.isArray(docs) ? docs : []).filter((doc) => doc && doc.status === "archived");
  }

  app.post("/api/suites", async (req, res) => {
    if (!databaseConnected()) return dbGuard(res);
    const { name, description = "", contractIds = [] } = req.body ?? {};
    if (!name || typeof name !== "string" || name.trim().length === 0) return res.status(400).json({ success: false, error: "Suite name is required." });
    if (name.trim().length > 140) return res.status(400).json({ success: false, error: "Suite name must be 140 characters or fewer." });
    if (!Array.isArray(contractIds)) return res.status(400).json({ success: false, error: "contractIds must be an array." });
    const unique = [...new Set(contractIds.map(String))];
    try {
      const archived = await findArchivedContractsByIds(unique);
      if (archived.length > 0) {
        const names = archived.map((doc) => doc.name || String(doc._id)).join(", ");
        return res.status(400).json({
          success: false,
          error: `Archived endpoints cannot be added to a suite: ${names}. Restore them first.`,
        });
      }
      const suite = await suiteModel.create({ name: name.trim(), description: String(description).trim().slice(0, 500), contractIds: unique });
      return res.status(201).json({ success: true, suite: serializeSuite(suite) });
    } catch (error) { return res.status(400).json({ success: false, error: error.message || "Suite could not be created." }); }
  });

  app.get("/api/suites/:id", async (req, res) => {
    if (!databaseConnected()) return dbGuard(res);
    try {
      const suite = await suiteModel.findById(req.params.id).lean();
      if (!suite) return res.status(404).json({ success: false, error: "Suite not found." });
      return res.json({ success: true, suite: serializeSuite(suite) });
    } catch (error) { return castGuard(error, res); }
  });

  app.put("/api/suites/:id", async (req, res) => {
    if (!databaseConnected()) return dbGuard(res);
    try {
      const existingSuite = await suiteModel.findById(req.params.id).lean();
      if (!existingSuite) return res.status(404).json({ success: false, error: "Suite not found." });
      const update = {};
      if (req.body?.name) update.name = String(req.body.name).trim().slice(0, 140);
      if (req.body?.description !== undefined) update.description = String(req.body.description).trim().slice(0, 500);
      if (Array.isArray(req.body?.contractIds)) {
        const nextIds = [...new Set(req.body.contractIds.map(String))];
        const existingSet = new Set((existingSuite.contractIds || []).map(String));
        const addedIds = nextIds.filter((id) => !existingSet.has(id));
        const archived = await findArchivedContractsByIds(addedIds);
        if (archived.length > 0) {
          const names = archived.map((doc) => doc.name || String(doc._id)).join(", ");
          return res.status(400).json({
            success: false,
            error: `Archived endpoints cannot be added to a suite: ${names}. Restore them first.`,
          });
        }
        update.contractIds = nextIds;
      }
      const suite = await suiteModel.findByIdAndUpdate(req.params.id, update, { new: true, runValidators: true }).lean();
      if (!suite) return res.status(404).json({ success: false, error: "Suite not found." });
      return res.json({ success: true, suite: serializeSuite(suite) });
    } catch (error) { return castGuard(error, res); }
  });

  app.delete("/api/suites/:id", async (req, res) => {
    if (!databaseConnected()) return dbGuard(res);
    try {
      const suite = await suiteModel.findByIdAndDelete(req.params.id);
      if (!suite) return res.status(404).json({ success: false, error: "Suite not found." });
      // Clean up run history for this suite
      await suiteRunModel.deleteMany({ suiteId: req.params.id }).catch(() => {});
      return res.json({ success: true });
    } catch (error) { return castGuard(error, res); }
  });

  // Track in-flight suite runs to prevent duplicate execution
  const runningIds = new Set();

  app.post("/api/suites/:id/run", liveRequestLimiter, async (req, res) => {
    if (!databaseConnected()) return dbGuard(res);
    if (runningIds.has(req.params.id)) return res.status(409).json({ success: false, error: "This suite is already running." });
    runningIds.add(req.params.id);
    try {
      const suite = await suiteModel.findById(req.params.id).lean();
      if (!suite) return res.status(404).json({ success: false, error: "Suite not found." });

      // Resolve contract objects
      const ids = [...new Set((suite.contractIds || []).map(String))];
      const validIds = ids.filter((id) => mongoose.isValidObjectId(id));
      let docs = [];
      let lookupError = null;
      if (validIds.length) {
        try { docs = await contractModel.find({ _id: { $in: validIds } }).lean(); }
        catch (error) { lookupError = error; }
      }
      const map = new Map(docs.map((doc) => [String(doc._id), doc]));
      const contracts = ids.map((id) => {
        if (!mongoose.isValidObjectId(id)) return { id, name: "Invalid contract reference", missingReason: `Invalid contract ID: ${id || "(empty)"}` };
        const contract = map.get(id);
        if (!contract) return { id, name: "Unavailable contract", missingReason: lookupError
          ? `Contract lookup unavailable: ${lookupError.message || "database lookup failed"}`
          : `Contract ${id} was deleted or could not be found.` };
        const ref = deriveBaselineReference(contract, { usedBaseline: true });
        return {
          id: String(contract._id), name: contract.name, url: contract.url,
          method: contract.method || "GET",
          status: contract.status || "active",
          baseline: contract.baseline ?? null,
          baselineVersionId: ref.baselineVersionId ? String(ref.baselineVersionId) : null,
          baselineVersion: ref.baselineVersion,
          baselineReferenceType: ref.baselineReferenceType,
          validationRules: contract.validationRules ?? null,
        };
      });

      const runResult = await runSuite(contracts, performLiveRequest);

      const runDoc = await suiteRunModel.create({
        suiteId: req.params.id,
        suiteName: suite.name,
        status: runResult.overallStatus,
        durationMs: runResult.durationMs,
        summary: runResult.summary,
        results: runResult.results,
      });

      let checkRunsMeta;
      try {
        checkRunsMeta = await persistSuiteCheckRuns({
          checkRunModel,
          suiteId: req.params.id,
          suiteRunId: String(runDoc._id),
          results: Array.isArray(runDoc.results) ? runDoc.results : runResult.results,
          contractsById: map,
          executedAt: runDoc.createdAt || new Date(),
        });
      } catch (err) {
        checkRunsMeta = {
          createdCount: 0,
          existingCount: 0,
          skippedInvalidCount: 0,
          errorCount: runResult.results.length,
          errors: [{ error: err?.message || "CheckRun persistence failed." }],
          checkRunIdsByEndpointId: {},
          retryAvailable: true,
        };
      }

      return res.json({ success: true, run: serializeRun(runDoc), checkRuns: checkRunsMeta });
    } catch (error) {
      return castGuard(error, res);
    } finally {
      runningIds.delete(req.params.id);
    }
  });

  // ── Read-only CheckRun history & idempotent suite-run retry ──────────────
  function parseCheckRunFilters(query = {}) {
    const filter = {};
    if (query.source !== undefined && query.source !== "") {
      if (typeof query.source !== "string" || !ALLOWED_CHECK_RUN_SOURCES.includes(query.source.trim())) {
        throw new BaselineServiceError(400, `Invalid source filter "${String(query.source)}". Allowed: ${ALLOWED_CHECK_RUN_SOURCES.join(", ")}.`);
      }
      filter.source = query.source.trim();
    }
    if (query.outcome !== undefined && query.outcome !== "") {
      if (typeof query.outcome !== "string" || !ALLOWED_CHECK_RUN_OUTCOMES.includes(query.outcome.trim())) {
        throw new BaselineServiceError(400, `Invalid outcome filter "${String(query.outcome)}". Allowed: ${ALLOWED_CHECK_RUN_OUTCOMES.join(", ")}.`);
      }
      filter.outcome = query.outcome.trim();
    }
    const rawPage = query.page ?? "1";
    const rawLimit = query.limit ?? "20";
    if (typeof rawPage !== "string" || !/^\d+$/.test(rawPage)) {
      throw new BaselineServiceError(400, "page must be a positive integer.");
    }
    if (typeof rawLimit !== "string" || !/^\d+$/.test(rawLimit)) {
      throw new BaselineServiceError(400, "limit must be an integer between 1 and 100.");
    }
    const page = Number(rawPage);
    const limit = Number(rawLimit);
    if (!Number.isSafeInteger(page) || page < 1) {
      throw new BaselineServiceError(400, "page must be a positive integer.");
    }
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
      throw new BaselineServiceError(400, "limit must be an integer between 1 and 100.");
    }
    return { filter, page, limit, skip: (page - 1) * limit };
  }

  async function queryCheckRunPage(filter, { page, limit, skip }) {
    const listQuery = checkRunModel.find(filter).sort({ executedAt: -1 });
    const skipped = typeof listQuery.skip === "function" ? listQuery.skip(skip) : listQuery;
    const limited = typeof skipped.limit === "function" ? skipped.limit(limit) : skipped;
    const itemsPromise = typeof limited.lean === "function" ? limited.lean() : limited;
    const countPromise = typeof checkRunModel.countDocuments === "function"
      ? checkRunModel.countDocuments(filter)
      : Promise.resolve(itemsPromise).then((rows) => rows.length);
    const [items, total] = await Promise.all([itemsPromise, countPromise]);
    return {
      success: true,
      checkRuns: (Array.isArray(items) ? items : []).map(serializeCheckRun),
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  app.get("/api/check-runs", async (req, res) => {
    if (!databaseConnected()) return dbGuard(res);
    try {
      const { filter, page, limit, skip } = parseCheckRunFilters(req.query);
      if (req.query?.endpointId !== undefined && req.query.endpointId !== "") {
        const eid = String(req.query.endpointId).trim();
        if (eid.startsWith("local-")) {
          return res.status(400).json({ success: false, error: "Local endpoint IDs are not stored in Atlas CheckRun history." });
        }
        if (!mongoose.isValidObjectId(eid)) {
          return res.status(400).json({ success: false, error: "Invalid endpointId filter." });
        }
        filter.endpointId = eid;
      }
      return res.json(await queryCheckRunPage(filter, { page, limit, skip }));
    } catch (error) {
      if (error instanceof BaselineServiceError) return res.status(error.statusCode).json({ success: false, error: error.message });
      return castGuard(error, res);
    }
  });

  app.get("/api/contracts/:id/check-runs", async (req, res) => {
    if (!databaseConnected()) return dbGuard(res);
    if (String(req.params.id).startsWith("local-")) {
      return res.status(400).json({ success: false, error: "Local endpoint IDs are not stored in Atlas CheckRun history." });
    }
    try {
      const contract = await contractModel.findById(req.params.id).lean();
      if (!contract) return res.status(404).json({ success: false, error: "Contract not found." });
      const { filter, page, limit, skip } = parseCheckRunFilters(req.query);
      filter.endpointId = contract._id;
      return res.json({
        endpointId: String(contract._id),
        ...(await queryCheckRunPage(filter, { page, limit, skip })),
      });
    } catch (error) {
      if (error instanceof BaselineServiceError) return res.status(error.statusCode).json({ success: false, error: error.message });
      return castGuard(error, res);
    }
  });

  app.get("/api/contracts/:id/check-runs/:checkRunId", async (req, res) => {
    if (!databaseConnected()) return dbGuard(res);
    if (String(req.params.id).startsWith("local-") || String(req.params.checkRunId).startsWith("local-")) {
      return res.status(400).json({ success: false, error: "Local IDs are not stored in Atlas CheckRun history." });
    }
    try {
      const contract = await contractModel.findById(req.params.id).lean();
      if (!contract) return res.status(404).json({ success: false, error: "Contract not found." });
      const doc = await checkRunModel.findOne({ _id: req.params.checkRunId, endpointId: contract._id }).lean();
      if (!doc) return res.status(404).json({ success: false, error: "CheckRun not found for this endpoint." });
      return res.json({ success: true, checkRun: serializeCheckRun(doc) });
    } catch (error) {
      return castGuard(error, res);
    }
  });

  app.get("/api/check-runs/:id", async (req, res) => {
    if (!databaseConnected()) return dbGuard(res);
    if (String(req.params.id).startsWith("local-")) {
      return res.status(400).json({ success: false, error: "Local IDs are not stored in Atlas CheckRun history." });
    }
    try {
      const query = { _id: req.params.id };
      if (req.query?.endpointId !== undefined && req.query.endpointId !== "") {
        const eid = String(req.query.endpointId).trim();
        if (eid.startsWith("local-")) return res.status(400).json({ success: false, error: "Local IDs are not stored in Atlas CheckRun history." });
        query.endpointId = eid;
      }
      const doc = await checkRunModel.findOne(query).lean();
      if (!doc) return res.status(404).json({ success: false, error: "CheckRun not found." });
      return res.json({ success: true, checkRun: serializeCheckRun(doc) });
    } catch (error) {
      return castGuard(error, res);
    }
  });

  app.get("/api/suite-runs/:runId/check-runs", async (req, res) => {
    if (!databaseConnected()) return dbGuard(res);
    try {
      const runDoc = await suiteRunModel.findById(req.params.runId).lean();
      if (!runDoc) return res.status(404).json({ success: false, error: "SuiteRun not found." });
      const listQuery = checkRunModel.find({ source: "test-suite", suiteRunId: String(runDoc._id) }).sort({ executedAt: -1 });
      const items = typeof listQuery.lean === "function" ? await listQuery.lean() : await listQuery;
      const checkRuns = (Array.isArray(items) ? items : []).map(serializeCheckRun);
      return res.json({ success: true, suiteRunId: String(runDoc._id), total: checkRuns.length, checkRuns });
    } catch (error) {
      return castGuard(error, res);
    }
  });

  app.post("/api/suite-runs/:runId/check-runs/retry", async (req, res) => {
    if (!databaseConnected()) return dbGuard(res);
    try {
      const runDoc = await suiteRunModel.findById(req.params.runId).lean();
      if (!runDoc) return res.status(404).json({ success: false, error: "SuiteRun not found." });
      // Idempotently persists CheckRuns from the stored SuiteRun.results[] snapshot
      // without re-executing any target HTTP request or refetching current Contract state.
      const checkRunsMeta = await persistSuiteCheckRuns({
        checkRunModel,
        suiteId: runDoc.suiteId,
        suiteRunId: String(runDoc._id),
        results: runDoc.results || [],
        contractsById: new Map(),
        executedAt: runDoc.createdAt || new Date(),
      });
      return res.json({ success: true, suiteRunId: String(runDoc._id), checkRuns: checkRunsMeta });
    } catch (error) {
      return castGuard(error, res);
    }
  });

  app.get("/api/suites/:id/runs", async (req, res) => {
    if (!databaseConnected()) return dbGuard(res);
    try {
      const runsPromise = suiteRunModel.find({ suiteId: req.params.id }).sort({ createdAt: -1 }).limit(20).lean();
      const countPromise = typeof suiteRunModel.countDocuments === "function"
        ? suiteRunModel.countDocuments({ suiteId: req.params.id })
        : runsPromise.then((runs) => runs.length);
      const [runs, total] = await Promise.all([runsPromise, countPromise]);
      return res.json({ success: true, runs: runs.map(serializeRun), total });
    } catch (error) { return castGuard(error, res); }
  });

  return app;
}

const serverShutdownPromises = new WeakMap();

export async function stopServer(server, { mongooseInstance } = {}) {
  if (server && serverShutdownPromises.has(server)) {
    return serverShutdownPromises.get(server);
  }

  const promise = (async () => {
    // 1. Cancel pending database retry timers immediately so no new attempts start
    stopDatabaseRetry();

    // 2. Stop accepting new HTTP requests and allow existing in-flight requests to drain
    let serverCloseError = null;
    if (server && server.listening) {
      try {
        await new Promise((resolve, reject) => {
          server.close((err) => (err ? reject(err) : resolve()));
        });
      } catch (err) {
        serverCloseError = err;
      }
    }

    // 3. Close the MongoDB connection after the HTTP server has finished draining requests
    await disconnectDatabase(mongooseInstance);

    // 4. Handle HTTP server close errors without silently claiming that shutdown succeeded
    if (serverCloseError) {
      throw serverCloseError;
    }
  })();

  if (server && typeof server === "object") {
    serverShutdownPromises.set(server, promise);
  }

  return promise;
}

export function setupGracefulShutdown(server, { exitProcess = true, mongooseInstance } = {}) {
  let isShuttingDown = false;
  let shutdownPromise = null;

  const shutdown = async (signal) => {
    if (isShuttingDown) {
      return shutdownPromise;
    }
    isShuttingDown = true;
    console.log(`Received ${signal}. Shutting down gracefully...`);
    shutdownPromise = (async () => {
      try {
        await stopServer(server, { mongooseInstance });
        if (exitProcess) process.exit(0);
      } catch (err) {
        console.error("Error during graceful shutdown:", err);
        if (exitProcess) process.exit(1);
        throw err;
      }
    })();
    return shutdownPromise;
  };

  const onSigTerm = () => shutdown("SIGTERM");
  const onSigInt = () => shutdown("SIGINT");

  process.on("SIGTERM", onSigTerm);
  process.on("SIGINT", onSigInt);

  return () => {
    process.removeListener("SIGTERM", onSigTerm);
    process.removeListener("SIGINT", onSigInt);
  };
}

const app = createApp();
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const server = app.listen(PORT, () => console.log(`ResponseRadar backend running on port ${PORT}`));
  connectDatabase();
  setupGracefulShutdown(server);
}

export default app;
