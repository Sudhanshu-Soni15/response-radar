/**
 * Idempotent migration script to create immutable BaselineVersion v1 records
 * for existing Contract documents with structured JSON baselines.
 *
 * Defaults to DRY-RUN mode (zero database writes):
 *   node server/scripts/migrate-baselines.js
 *
 * To execute writes explicitly:
 *   node server/scripts/migrate-baselines.js --apply
 */
import dotenv from "dotenv";
import mongoose from "mongoose";
import { fileURLToPath } from "node:url";
import { BaselineVersion, Contract } from "../db.js";
import { hasStructuredBaseline } from "../url-identity.js";

async function unwrap(queryOrPromise) {
  if (queryOrPromise && typeof queryOrPromise.lean === "function") {
    return queryOrPromise.lean();
  }
  return queryOrPromise;
}

/**
 * Pure migration planner — exported for deterministic unit tests.
 */
export function planBaselineMigration({
  contracts = [],
  existingVersions = [],
  now = new Date(),
} = {}) {
  const versionsByEndpoint = new Map();
  const duplicateVersionKeys = [];
  const seenKeys = new Set();

  for (const versionDoc of existingVersions) {
    const endpointId = String(versionDoc.endpointId);
    const key = `${endpointId}:${versionDoc.version}`;
    if (seenKeys.has(key)) {
      duplicateVersionKeys.push({ endpointId, version: versionDoc.version, versionId: String(versionDoc._id) });
    } else {
      seenKeys.add(key);
    }
    if (!versionsByEndpoint.has(endpointId)) {
      versionsByEndpoint.set(endpointId, []);
    }
    versionsByEndpoint.get(endpointId).push(versionDoc);
  }

  const withStructuredBaselines = [];
  const withoutBaselines = [];
  const invalidLegacyBaselines = [];
  const alreadyMigrated = [];
  const inconsistentReferences = [];
  const versionsToCreate = [];
  const pointerRepairs = [];

  for (const contract of contracts) {
    const endpointId = String(contract._id);
    const existingForEndpoint = versionsByEndpoint.get(endpointId) || [];
    const maxExistingVersion = existingForEndpoint.reduce(
      (max, v) => Math.max(max, Number(v.version) || 0),
      0,
    );
    const activePointerId = contract.activeBaselineVersionId
      ? String(contract.activeBaselineVersionId)
      : null;

    if (activePointerId) {
      const target = existingForEndpoint.find((v) => String(v._id) === activePointerId);
      if (!target) {
        inconsistentReferences.push({
          endpointId,
          name: contract.name,
          issue: "activeBaselineVersionId does not match any BaselineVersion for this endpoint.",
          activeBaselineVersionId: activePointerId,
        });
      }
    }

    const storedCounter = typeof contract.baselineVersionCounter === "number"
      ? contract.baselineVersionCounter
      : 0;
    if (maxExistingVersion > storedCounter) {
      inconsistentReferences.push({
        endpointId,
        name: contract.name,
        issue: "baselineVersionCounter is behind the highest existing BaselineVersion.",
        baselineVersionCounter: storedCounter,
        maxExistingVersion,
      });
    }

    if (contract.baseline === null || contract.baseline === undefined) {
      withoutBaselines.push({ endpointId, name: contract.name, url: contract.url });
      if (existingForEndpoint.length > 0) {
        alreadyMigrated.push({ endpointId, name: contract.name, existingVersionCount: existingForEndpoint.length });
      }
      continue;
    }

    if (!hasStructuredBaseline(contract.baseline)) {
      invalidLegacyBaselines.push({
        endpointId,
        name: contract.name,
        url: contract.url,
        actualType: typeof contract.baseline,
      });
      continue;
    }

    withStructuredBaselines.push({ endpointId, name: contract.name });

    const existingV1 = existingForEndpoint.find((v) => v.version === 1);
    if (existingForEndpoint.length > 0) {
      alreadyMigrated.push({
        endpointId,
        name: contract.name,
        existingVersionCount: existingForEndpoint.length,
      });
      // Safe partial-migration repair: only fill missing pointer when no active version is set.
      if (!activePointerId && existingV1) {
        pointerRepairs.push({
          endpointId,
          name: contract.name,
          versionId: String(existingV1._id),
          version: 1,
          minCounter: Math.max(storedCounter, maxExistingVersion, 1),
          expectedRevision: typeof contract.baselineOperationRevision === "number"
            ? contract.baselineOperationRevision
            : 0,
        });
      }
      continue;
    }

    const estimatedCapturedAt = contract.updatedAt || contract.createdAt || now;
    versionsToCreate.push({
      endpointId: contract._id,
      endpointIdString: endpointId,
      name: contract.name,
      version: 1,
      capturedUrl: contract.url,
      body: contract.baseline,
      httpStatus: contract.baselineStatus ?? null,
      contentType: null,
      capturedAt: estimatedCapturedAt instanceof Date ? estimatedCapturedAt : new Date(estimatedCapturedAt),
      captureSource: "migration",
      expectedRevision: typeof contract.baselineOperationRevision === "number"
        ? contract.baselineOperationRevision
        : null,
      minCounter: Math.max(storedCounter, 1),
    });
  }

  return {
    totalContracts: contracts.length,
    contractsWithStructuredBaselines: withStructuredBaselines.length,
    contractsWithoutBaselines: withoutBaselines.length,
    invalidLegacyBaselineCount: invalidLegacyBaselines.length,
    invalidLegacyBaselines,
    alreadyMigratedCount: alreadyMigrated.length,
    alreadyMigrated,
    existingBaselineVersionCount: existingVersions.length,
    versionsToCreateCount: versionsToCreate.length,
    versionsToCreate,
    pointerRepairsCount: pointerRepairs.length,
    pointerRepairs,
    duplicateVersionKeys,
    inconsistentReferences,
    timestampNote: "capturedAt uses historical Contract updatedAt/createdAt estimate, not an exact original approval timestamp.",
  };
}

/**
 * Executes the migration plan in dry-run (default) or `--apply` mode.
 */
export async function runBaselineMigration({
  contractModel,
  baselineVersionModel,
  apply = false,
  now = new Date(),
} = {}) {
  const [contracts, existingVersions] = await Promise.all([
    unwrap(contractModel.find({})),
    unwrap(baselineVersionModel.find({})),
  ]);

  const plan = planBaselineMigration({ contracts, existingVersions, now });
  const report = {
    mode: apply ? "apply" : "dry-run",
    ...plan,
    appliedVersionsCreated: 0,
    appliedPointersUpdated: 0,
    skippedConcurrentOrDuplicate: 0,
    errors: [],
    // Keep verbose bodies out of printed summary report.
    versionsToCreate: plan.versionsToCreate.map(({ body: _body, ...meta }) => meta),
  };

  if (!apply) {
    return report;
  }

  // Repair partial migrations where v1 exists but Contract.activeBaselineVersionId is still null.
  for (const repair of plan.pointerRepairs) {
    try {
      const updated = await unwrap(
        contractModel.findOneAndUpdate(
          { _id: repair.endpointId, activeBaselineVersionId: null },
          {
            $set: {
              activeBaselineVersionId: repair.versionId,
              activeBaselineVersion: repair.version,
            },
            $max: { baselineVersionCounter: repair.minCounter },
          },
          { new: true },
        ),
      );
      if (updated) {
        report.appliedPointersUpdated += 1;
      } else {
        report.skippedConcurrentOrDuplicate += 1;
      }
    } catch (err) {
      report.errors.push({ endpointId: repair.endpointId, stage: "pointer-repair", error: err.message });
    }
  }

  // Create immutable v1 snapshots and conditionally activate pointers.
  for (const entry of plan.versionsToCreate) {
    let versionDoc = null;
    try {
      versionDoc = await baselineVersionModel.create({
        endpointId: entry.endpointId,
        version: 1,
        capturedUrl: entry.capturedUrl,
        body: entry.body,
        httpStatus: entry.httpStatus,
        contentType: null,
        capturedAt: entry.capturedAt,
        captureSource: "migration",
      });
      report.appliedVersionsCreated += 1;
    } catch (err) {
      // Idempotent handling if another run already created v1.
      if (err?.code === 11000) {
        versionDoc = await unwrap(
          baselineVersionModel.findOne({ endpointId: entry.endpointId, version: 1 }),
        );
        report.skippedConcurrentOrDuplicate += 1;
      } else {
        report.errors.push({ endpointId: entry.endpointIdString, stage: "create-version", error: err.message });
        continue;
      }
    }

    if (!versionDoc) continue;

    try {
      const filter = {
        _id: entry.endpointId,
        activeBaselineVersionId: null,
      };
      const updated = await unwrap(
        contractModel.findOneAndUpdate(
          filter,
          {
            $set: {
              activeBaselineVersionId: versionDoc._id,
              activeBaselineVersion: 1,
            },
            $max: { baselineVersionCounter: entry.minCounter },
          },
          { new: true },
        ),
      );
      if (updated) {
        report.appliedPointersUpdated += 1;
      } else {
        report.skippedConcurrentOrDuplicate += 1;
      }
    } catch (err) {
      report.errors.push({ endpointId: entry.endpointIdString, stage: "activate-pointer", error: err.message });
    }
  }

  return report;
}

async function runCli() {
  dotenv.config({ path: fileURLToPath(new URL("../.env", import.meta.url)) });
  const apply = process.argv.includes("--apply");
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error("MONGODB_URI is not configured. Baseline migration aborted.");
    process.exitCode = 1;
    return;
  }

  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 5000,
    connectTimeoutMS: 5000,
  });
  try {
    const report = await runBaselineMigration({
      contractModel: Contract,
      baselineVersionModel: BaselineVersion,
      apply,
    });
    console.log(JSON.stringify(report, null, 2));
  } finally {
    await mongoose.disconnect();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runCli().catch((err) => {
    console.error("Migration failed:", err.message);
    process.exit(1);
  });
}
