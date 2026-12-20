export const pretty = (value) => JSON.stringify(value, null, 2);

export const formatDate = (value) =>
  new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));

export const titleFor = () => `Response comparison · ${formatDate(new Date())}`;

export function normalizeUrl(value) {
  if (!value || typeof value !== "string") return "";
  const trimmed = value.trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    // Fragments are never transmitted in HTTP GET requests, so they do not
    // distinguish endpoint identity.
    parsed.hash = "";
    // Preserve non-root pathname trailing slashes and query parameters verbatim
    // because HTTP routers may treat /users and /users/ as distinct endpoints.
    // The standard URL parser already canonicalizes root URLs to "/".
    return parsed.href;
  } catch {
    return trimmed;
  }
}

export const statusCodeColor = (status) =>
  status >= 200 && status < 300
    ? "text-emerald-600"
    : status >= 300 && status < 400
      ? "text-amber-600"
      : "text-rose-600";

export const formatByteSize = (bytes) =>
  bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`;
