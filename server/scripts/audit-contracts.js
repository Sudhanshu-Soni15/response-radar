/**
 * Read-only migration audit script for ResponseRadar Contract records.
 *
 * Usage (read-only — never modifies MongoDB documents):
 *   node server/scripts/audit-contracts.js
 */
import dotenv from "dotenv";
import mongoose from "mongoose";
import { fileURLToPath } from "node:url";
import { Contract, Suite } from "../db.js";
import { validateRules } from "../contract-validator.js";
import {
  hasStructuredBaseline,
  isValidHttpUrl,
  normalizeEndpointUrl,
} from "../url-identity.js";

/**
 * Pure audit report builder — exported for deterministic unit tests.
 */
export function buildContractsAuditReport({ contracts = [], suites = [] } = {}) {
  const suiteRefsByContract = new Map();
  for (const suite of suites) {
    const suiteId = String(suite._id ?? suite.id ?? "");
    const suiteName = suite.name || "";
    const ids = Array.isArray(suite.contractIds) ? suite.contractIds : [];
    for (const rawId of ids) {
      const id = String(rawId);
      if (!suiteRefsByContract.has(id)) suiteRefsByContract.set(id, []);
      suiteRefsByContract.get(id).push({ suiteId, suiteName });
    }
  }

  const invalidUrls = [];
  const missingBaselines = [];
  const nonStructuredBaselines = [];
  const invalidValidationRules = [];
  const referencedBySuites = [];
  const unreferencedContracts = [];
  const groupsMap = new Map();

  for (const contract of contracts) {
    const id = String(contract._id ?? contract.id ?? "");
    const name = contract.name || "";
    const url = typeof contract.url === "string" ? contract.url : "";
    const method = (contract.method || "GET").toUpperCase();
    const status = contract.status || "active";
    const normalizedUrl = normalizeEndpointUrl(url);
    const refs = suiteRefsByContract.get(id) || [];

    if (!isValidHttpUrl(url)) {
      invalidUrls.push({ id, name, url });
    }

    const baseline = contract.baseline;
    const hasBaseline = hasStructuredBaseline(baseline);
    if (baseline === undefined || baseline === null) {
      missingBaselines.push({ id, name, url });
    } else if (!hasBaseline) {
      nonStructuredBaselines.push({
        id,
        name,
        url,
        actualType: typeof baseline,
      });
    }

    if (contract.validationRules !== undefined && contract.validationRules !== null) {
      const check = validateRules(contract.validationRules);
      if (!check.valid) {
        invalidValidationRules.push({ id, name, errors: check.errors });
      }
    }

    if (refs.length > 0) {
      referencedBySuites.push({ id, name, suites: refs });
    } else {
      unreferencedContracts.push({ id, name, url });
    }

    const key = `${method} ${normalizedUrl}`;
    if (!groupsMap.has(key)) {
      groupsMap.set(key, { method, normalizedUrl, contracts: [] });
    }
    groupsMap.get(key).contracts.push({
      id,
      name,
      url,
      status,
      hasBaseline,
      suiteCount: refs.length,
    });
  }

  const groups = [...groupsMap.values()];
  const duplicateGroups = groups.filter((group) => group.contracts.length > 1);

  return {
    readOnly: true,
    totalContracts: contracts.length,
    validUrlCount: contracts.length - invalidUrls.length,
    invalidUrlCount: invalidUrls.length,
    invalidUrls,
    groups,
    duplicateGroups,
    referencedBySuites,
    unreferencedContracts,
    missingBaselines,
    nonStructuredBaselines,
    invalidValidationRules,
  };
}

async function runCli() {
  dotenv.config({ path: fileURLToPath(new URL("../.env", import.meta.url)) });
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error("MONGODB_URI is not configured. Read-only audit aborted.");
    process.exitCode = 1;
    return;
  }

  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 5000,
    connectTimeoutMS: 5000,
  });
  try {
    const [contracts, suites] = await Promise.all([
      Contract.find({}).lean(),
      Suite.find({}).lean(),
    ]);
    const report = buildContractsAuditReport({ contracts, suites });
    console.log(JSON.stringify(report, null, 2));
  } finally {
    await mongoose.disconnect();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runCli().catch((err) => {
    console.error("Audit failed:", err.message);
    process.exit(1);
  });
}
