/**
 * Pure response-body classification, operation-eligibility, and HTTP-status
 * comparison helpers for the Live API workbench.
 *
 * Keeps structural JSON eligibility separate from HTTP status without altering
 * comparison semantics or backend payloads.
 */

export function extractMediaType(contentType) {
  if (!contentType || typeof contentType !== "string") return "";
  return contentType.split(";")[0].trim().toLowerCase();
}

export function isJsonContentType(contentType) {
  const mediaType = extractMediaType(contentType);
  return mediaType === "application/json" || mediaType.endsWith("+json");
}

export function isStructuredJsonValue(value) {
  return value !== null && typeof value === "object";
}

export function isHttp2xx(status) {
  return (
    typeof status === "number" &&
    Number.isFinite(status) &&
    status >= 200 &&
    status < 300
  );
}

/**
 * Classifies a raw response body alongside its declared Content-Type header.
 * Never throws on malformed JSON and always preserves `rawBody`.
 *
 * Possible `bodyKind` values:
 * - "empty"
 * - "structured-json"
 * - "json-primitive"
 * - "malformed-json"
 * - "non-json"
 */
export function classifyResponseBody(rawBody, contentType = "") {
  const text =
    typeof rawBody === "string"
      ? rawBody
      : rawBody == null
        ? ""
        : String(rawBody);
  const mediaType = extractMediaType(contentType);
  const declaresJson = isJsonContentType(contentType);

  if (text.trim().length === 0) {
    return {
      bodyKind: "empty",
      rawBody: text,
      parsed: null,
      isJson: false,
      isStructuredJson: false,
      declaresJson,
      mediaType: mediaType || "unknown",
      contentTypeMismatch: false,
      parseError: null,
    };
  }

  try {
    const parsed = JSON.parse(text);
    const structured = isStructuredJsonValue(parsed);
    return {
      bodyKind: structured ? "structured-json" : "json-primitive",
      rawBody: text,
      parsed,
      isJson: true,
      isStructuredJson: structured,
      declaresJson,
      mediaType: mediaType || "unknown",
      contentTypeMismatch: !declaresJson,
      parseError: null,
    };
  } catch (err) {
    if (declaresJson) {
      return {
        bodyKind: "malformed-json",
        rawBody: text,
        parsed: null,
        isJson: false,
        isStructuredJson: false,
        declaresJson: true,
        mediaType: mediaType || "application/json",
        contentTypeMismatch: false,
        parseError: err?.message || "Invalid JSON syntax.",
      };
    }

    return {
      bodyKind: "non-json",
      rawBody: text,
      parsed: null,
      isJson: false,
      isStructuredJson: false,
      declaresJson: false,
      mediaType: mediaType || "unknown",
      contentTypeMismatch: false,
      parseError: null,
    };
  }
}

export function describeIneligibleReason(bodyKind) {
  switch (bodyKind) {
    case "empty":
      return "Empty responses cannot be saved as baselines or compared structurally.";
    case "json-primitive":
      return "JSON primitive responses (string, number, boolean, or null) are not supported for baseline saving, structural comparison, or contract validation. Return a JSON object or array.";
    case "malformed-json":
      return "Malformed JSON cannot be saved as a baseline, compared structurally, or validated.";
    case "non-json":
      return "Non-JSON responses cannot be saved as baselines, compared structurally, or validated. A JSON object or array is required.";
    default:
      return "Only valid JSON objects or arrays are eligible for this operation.";
  }
}

export function getOperationEligibility({ resp, liveBaseline, sameSelectedUrl }) {
  const responseStructured = Boolean(resp?.isStructuredJson);
  const baselineStructured = Boolean(
    liveBaseline &&
      (liveBaseline.isStructuredJson ??
        isStructuredJsonValue(liveBaseline.body)),
  );
  const isTargetNon2xx = Boolean(
    resp && typeof resp.status === "number" && !isHttp2xx(resp.status),
  );

  const canSaveBaseline = responseStructured;
  const requiresNon2xxConfirmation = responseStructured && isTargetNon2xx;
  const canCompareWithBaseline = Boolean(
    responseStructured && baselineStructured && sameSelectedUrl,
  );

  let compareDisabledReason = null;
  if (resp && liveBaseline && sameSelectedUrl && !canCompareWithBaseline) {
    if (!responseStructured) {
      compareDisabledReason = describeIneligibleReason(resp.bodyKind);
    } else if (!baselineStructured) {
      compareDisabledReason =
        liveBaseline.hasBaseline === false
          ? "No approved baseline exists for this endpoint yet. Save a baseline first to compare structurally."
          : "The saved baseline is not a structured JSON object or array and cannot be compared structurally.";
    }
  }

  return {
    responseStructured,
    baselineStructured,
    isTargetNon2xx,
    canSaveBaseline,
    requiresNon2xxConfirmation,
    canCompareWithBaseline,
    canValidate: responseStructured,
    canGenerateSchema: responseStructured,
    baselineSaveDisabledReason:
      resp && !canSaveBaseline ? describeIneligibleReason(resp.bodyKind) : null,
    compareDisabledReason,
  };
}

/**
 * Compares baseline and current target HTTP status codes independently of
 * structural JSON drift.
 */
export function compareHttpStatus(baselineStatus, currentStatus) {
  const hasBaselineStatus =
    typeof baselineStatus === "number" && Number.isFinite(baselineStatus);
  const hasCurrentStatus =
    typeof currentStatus === "number" && Number.isFinite(currentStatus);

  return {
    hasBaselineStatus,
    hasCurrentStatus,
    baselineStatus: hasBaselineStatus ? baselineStatus : null,
    currentStatus: hasCurrentStatus ? currentStatus : null,
    baselineIs2xx: hasBaselineStatus ? isHttp2xx(baselineStatus) : null,
    currentIs2xx: hasCurrentStatus ? isHttp2xx(currentStatus) : null,
    statusChanged:
      hasBaselineStatus && hasCurrentStatus && baselineStatus !== currentStatus,
    category: !hasCurrentStatus
      ? "unknown"
      : isHttp2xx(currentStatus)
        ? "2xx"
        : "non-2xx",
  };
}

/**
 * Resolves the display string for the response body viewer.
 * For `structured-json`, `"raw"` returns the original body verbatim without
 * reserializing, while `"pretty"` formats the parsed JSON with indentation.
 * Non-structured classifications retain their existing presentation.
 */
export function resolveResponseDisplay({ classification, viewMode = "pretty" }) {
  const rawText =
    typeof classification?.rawBody === "string"
      ? classification.rawBody
      : typeof classification?.body === "string"
        ? classification.body
        : "";

  if (classification?.bodyKind === "structured-json") {
    if (viewMode === "raw") {
      return { mode: "raw", text: rawText, supportsToggle: true };
    }
    return {
      mode: "pretty",
      text: JSON.stringify(classification.parsed, null, 2),
      supportsToggle: true,
    };
  }

  if (classification?.isJson) {
    return {
      mode: "pretty",
      text: JSON.stringify(classification.parsed, null, 2),
      supportsToggle: false,
    };
  }

  return { mode: "raw", text: rawText, supportsToggle: false };
}
