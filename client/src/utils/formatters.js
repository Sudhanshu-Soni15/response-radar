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
  try {
    const parsed = new URL(trimmed);
    let href = parsed.href;
    if (href.endsWith("/") && parsed.pathname.length > 1) {
      href = href.slice(0, -1);
    }
    return href;
  } catch {
    return trimmed.replace(/\/+$/, "");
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
