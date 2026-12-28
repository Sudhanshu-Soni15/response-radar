import { ALLOWED_BASELINE_CAPTURE_SOURCES } from "./db.js";
import {
  hasStructuredBaseline,
  isValidHttpUrl,
  normalizeEndpointUrl,
} from "./url-identity.js";

async function unwrap(queryOrPromise) {
  if (queryOrPromise && typeof queryOrPromise.lean === "function") {
    return queryOrPromise.lean();
  }
  return queryOrPromise;
}

export class BaselineServiceError extends Error {
  constructor(statusCode, message, extra = {}) {
    super(message);
    this.name = "BaselineServiceError";
    this.statusCode = statusCode;
    Object.assign(this, extra);
  }
}

export function normalizeHttpStatus(value) {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "number" || !Number.isInteger(value) || value < 100 || value > 599) {
    throw new BaselineServiceError(400, "httpStatus must be a valid HTTP status integer between 100 and 599.");
  }
  return value;
}

export function normalizeContentType(value) {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") {
    throw new BaselineServiceError(400, "contentType must be a string or null.");
  }
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, 256);
}

export function serializeBaselineVersionSummary(doc, activeVersionId = null) {
  const id = String(doc._id);
  return {
    id,
    versionId: id,
    endpointId: String(doc.endpointId),
    version: doc.version,
    capturedUrl: doc.capturedUrl,
    httpStatus: doc.httpStatus ?? null,
    contentType: doc.contentType ?? null,
    capturedAt: doc.capturedAt,
    captureSource: doc.captureSource || "manual",
    createdAt: doc.createdAt ?? doc.capturedAt,
    active: Boolean(activeVersionId && id === String(activeVersionId)),
  };
}

export function serializeBaselineVersionDetail(doc, activeVersionId = null) {
  return {
    ...serializeBaselineVersionSummary(doc, activeVersionId),
    body: doc.body,
  };
}

/**
 * Creates a new immutable BaselineVersion and conditionally activates it on
 * the owning Contract document.
 *
 * Concurrency protocol (no multi-document MongoDB transaction required):
 * 1. Atomically `$inc` `baselineVersionCounter` and `baselineOperationRevision`
 *    on the Contract document to reserve a unique version number and revision.
 * 2. Insert the immutable BaselineVersion record.
 * 3. Conditionally update the Contract active pointers and legacy snapshot
 *    ONLY if `baselineOperationRevision` still matches the reserved revision.
 *    If another save or clear bumped the revision meanwhile, the version is
 *    retained in history as non-active and `{ activated: false, stale: true }`
 *    is returned so the older request never overwrites a newer approval.
 */
export async function createBaselineVersion({
  contractModel,
  baselineVersionModel,
  endpointId,
  body,
  capturedUrl,
  httpStatus = null,
  contentType = null,
  captureSource = "manual",
  capturedAt = new Date(),
  otherUpdates = {},
  // Optional test hooks for deterministic out-of-order concurrency testing
  onAfterReserve,
  onBeforeActivate,
}) {
  if (!hasStructuredBaseline(body)) {
    throw new BaselineServiceError(400, "Baseline must be a JSON object or array.");
  }
  if (!isValidHttpUrl(capturedUrl)) {
    throw new BaselineServiceError(400, "A valid http:// or https:// capturedUrl is required.");
  }
  if (!ALLOWED_BASELINE_CAPTURE_SOURCES.includes(captureSource)) {
    throw new BaselineServiceError(400, `Invalid captureSource "${String(captureSource)}".`);
  }
  const cleanStatus = normalizeHttpStatus(httpStatus);
  const cleanContentType = normalizeContentType(contentType);
  const trimmedCapturedUrl = capturedUrl.trim();

  const existingContract = await unwrap(contractModel.findById(endpointId));
  if (!existingContract) {
    throw new BaselineServiceError(404, "Contract not found.");
  }

  if (normalizeEndpointUrl(trimmedCapturedUrl) !== normalizeEndpointUrl(existingContract.url)) {
    throw new BaselineServiceError(
      400,
      "Captured URL does not match this endpoint's registered URL.",
    );
  }

  // Step 1: atomically reserve version number and operation revision.
  const reserved = await unwrap(
    contractModel.findOneAndUpdate(
      { _id: existingContract._id },
      { $inc: { baselineVersionCounter: 1, baselineOperationRevision: 1 } },
      { new: true },
    ),
  );
  if (!reserved) {
    throw new BaselineServiceError(404, "Contract not found.");
  }

  const reservedVersion = reserved.baselineVersionCounter;
  const reservedRevision = reserved.baselineOperationRevision;
  if (typeof onAfterReserve === "function") {
    await onAfterReserve({ version: reservedVersion, revision: reservedRevision });
  }

  // Step 2: create the immutable BaselineVersion record.
  const versionDoc = await baselineVersionModel.create({
    endpointId: existingContract._id,
    version: reservedVersion,
    capturedUrl: trimmedCapturedUrl,
    body,
    httpStatus: cleanStatus,
    contentType: cleanContentType,
    capturedAt,
    captureSource,
  });

  if (typeof onBeforeActivate === "function") {
    await onBeforeActivate({
      version: reservedVersion,
      revision: reservedRevision,
      versionId: String(versionDoc._id),
    });
  }

  const safeOtherUpdates =
    otherUpdates && typeof otherUpdates === "object" && !Array.isArray(otherUpdates)
      ? otherUpdates
      : {};

  // Step 3: conditionally activate ONLY if no newer save/clear superseded this revision.
  // Spread any validated metadata updates into the same atomic document write so
  // a stale (409) operation never partially persists metadata changes.
  const activatedContract = await unwrap(
    contractModel.findOneAndUpdate(
      { _id: existingContract._id, baselineOperationRevision: reservedRevision },
      {
        $set: {
          ...safeOtherUpdates,
          activeBaselineVersionId: versionDoc._id,
          activeBaselineVersion: reservedVersion,
          baseline: body,
          baselineStatus: cleanStatus,
        },
      },
      { new: true, runValidators: true },
    ),
  );

  if (!activatedContract) {
    const currentContract = await unwrap(contractModel.findById(existingContract._id));
    return {
      activated: false,
      stale: true,
      version: versionDoc,
      contract: currentContract,
    };
  }

  return {
    activated: true,
    stale: false,
    version: versionDoc,
    contract: activatedContract,
  };
}

/**
 * Clears the active baseline pointers and legacy snapshot while preserving all
 * historical BaselineVersion records and keeping `baselineVersionCounter`
 * monotonically increasing.
 */
export async function clearActiveBaseline({
  contractModel,
  endpointId,
  otherUpdates = {},
}) {
  const updated = await unwrap(
    contractModel.findOneAndUpdate(
      { _id: endpointId },
      {
        $inc: { baselineOperationRevision: 1 },
        $set: {
          ...otherUpdates,
          activeBaselineVersionId: null,
          activeBaselineVersion: null,
          baseline: null,
          baselineStatus: null,
        },
      },
      { new: true, runValidators: true },
    ),
  );
  if (!updated) {
    throw new BaselineServiceError(404, "Contract not found.");
  }
  return updated;
}
