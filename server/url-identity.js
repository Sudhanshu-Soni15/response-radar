/**
 * url-identity.js
 * ---------------
 * Backend endpoint URL identity helper mirroring Stage 0B.4.1 semantics from
 * client/src/utils/formatters.js.
 *
 * - Returns "" for non-string or blank input.
 * - Uses standard URL parsing (lowercases scheme/hostname, strips default ports).
 * - Removes fragments (#...) because HTTP GET requests never transmit them.
 * - Preserves non-root trailing slashes, query order, repeated keys, empty
 *   values, and percent-encoding verbatim.
 * - Never throws on invalid input.
 */
export function normalizeEndpointUrl(value) {
  if (!value || typeof value !== "string") return "";
  const trimmed = value.trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    parsed.hash = "";
    return parsed.href;
  } catch {
    return trimmed;
  }
}

export function isValidHttpUrl(value) {
  if (!value || typeof value !== "string" || !value.trim()) return false;
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function hasStructuredBaseline(baseline) {
  return baseline !== null && baseline !== undefined && typeof baseline === "object";
}
