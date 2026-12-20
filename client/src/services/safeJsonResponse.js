/**
 * Safe response parser for ResponseRadar backend API calls.
 *
 * Reads the response body as text first so non-JSON, HTML, or empty backend
 * error responses yield meaningful HTTP status messages instead of raw JSON
 * SyntaxError exceptions.
 */
function formatHttpLabel(status, statusText) {
  const label = statusText ? `HTTP ${status} ${statusText}` : `HTTP ${status}`;
  return label.trim();
}

function summarizeTextError(text, status, statusText) {
  const httpLabel = formatHttpLabel(status, statusText);
  const trimmed = text.trim();
  if (!trimmed) {
    return `Backend returned ${httpLabel} with an empty response body.`;
  }
  const looksLikeHtml = /^\s*</.test(trimmed);
  if (looksLikeHtml) {
    return `Backend returned ${httpLabel} (non-JSON HTML response).`;
  }
  const snippet = trimmed.length > 160 ? `${trimmed.slice(0, 157)}...` : trimmed;
  return `Backend returned ${httpLabel}: ${snippet}`;
}

export async function parseApiResponse(response) {
  const status = typeof response?.status === "number" ? response.status : 0;
  const statusText =
    typeof response?.statusText === "string" ? response.statusText.trim() : "";
  const ok = Boolean(response?.ok);
  const rawText = await response.text();
  const trimmed = rawText.trim();

  if (trimmed.length === 0) {
    const httpLabel = formatHttpLabel(status, statusText);
    return {
      ok: false,
      status,
      statusText,
      isJson: false,
      data: {
        success: false,
        error: `Backend returned ${httpLabel} with an empty response body.`,
      },
    };
  }

  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return {
      ok: false,
      status,
      statusText,
      isJson: false,
      data: {
        success: false,
        error: summarizeTextError(rawText, status, statusText),
      },
    };
  }

  if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
    if (!ok && !parsed.error) {
      return {
        ok,
        status,
        statusText,
        isJson: true,
        data: {
          ...parsed,
          success: parsed.success ?? false,
          error: `Backend returned ${formatHttpLabel(status, statusText)}.`,
        },
      };
    }
    return { ok, status, statusText, isJson: true, data: parsed };
  }

  const httpLabel = formatHttpLabel(status, statusText);
  return {
    ok: false,
    status,
    statusText,
    isJson: true,
    data: {
      success: false,
      error: `Backend returned unexpected JSON payload (${httpLabel}).`,
    },
  };
}
