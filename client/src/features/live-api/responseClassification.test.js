import assert from "node:assert/strict";
import test from "node:test";
import { parseApiResponse } from "../../services/safeJsonResponse.js";
import {
  classifyResponseBody,
  compareHttpStatus,
  getOperationEligibility,
  resolveResponseDisplay,
} from "./responseClassification.js";

function mockResponse({ ok, status, statusText = "", body = "" }) {
  return {
    ok,
    status,
    statusText,
    async text() {
      return body;
    },
  };
}

// ── Classification ───────────────────────────────────────────────────────────

test("classifies JSON object as structured-json", () => {
  const result = classifyResponseBody('{"id":1,"name":"Ada"}', "application/json; charset=utf-8");
  assert.equal(result.bodyKind, "structured-json");
  assert.equal(result.isJson, true);
  assert.equal(result.isStructuredJson, true);
  assert.equal(result.contentTypeMismatch, false);
  assert.deepEqual(result.parsed, { id: 1, name: "Ada" });
  assert.equal(result.rawBody, '{"id":1,"name":"Ada"}');
});

test("classifies JSON array as structured-json", () => {
  const result = classifyResponseBody('[1,2,3]', "application/json");
  assert.equal(result.bodyKind, "structured-json");
  assert.equal(result.isJson, true);
  assert.equal(result.isStructuredJson, true);
  assert.deepEqual(result.parsed, [1, 2, 3]);
});

test("classifies JSON primitives (null, string, number, boolean) as json-primitive", () => {
  const cases = [
    ["null", null],
    ['"hello"', "hello"],
    ["42", 42],
    ["true", true],
    ["false", false],
  ];
  for (const [raw, expected] of cases) {
    const result = classifyResponseBody(raw, "application/json");
    assert.equal(result.bodyKind, "json-primitive", `Expected json-primitive for ${raw}`);
    assert.equal(result.isJson, true);
    assert.equal(result.isStructuredJson, false);
    assert.equal(result.parsed, expected);
    assert.equal(result.rawBody, raw);
  }
});

test("classifies empty and whitespace-only bodies as empty", () => {
  for (const raw of ["", "   \n\t  "]) {
    const result = classifyResponseBody(raw, "application/json");
    assert.equal(result.bodyKind, "empty");
    assert.equal(result.isJson, false);
    assert.equal(result.isStructuredJson, false);
    assert.equal(result.rawBody, raw);
  }
});

test("classifies malformed JSON with application/json as malformed-json", () => {
  const result = classifyResponseBody('{"id":', "application/json");
  assert.equal(result.bodyKind, "malformed-json");
  assert.equal(result.isJson, false);
  assert.equal(result.isStructuredJson, false);
  assert.equal(result.declaresJson, true);
  assert.ok(result.parseError);
  assert.equal(result.rawBody, '{"id":');
});

test("classifies malformed JSON with +json media type as malformed-json", () => {
  const result = classifyResponseBody('{bad', "application/problem+json; charset=utf-8");
  assert.equal(result.bodyKind, "malformed-json");
  assert.equal(result.isJson, false);
  assert.equal(result.isStructuredJson, false);
  assert.equal(result.mediaType, "application/problem+json");
});

test("classifies ordinary HTML and plain text as non-json", () => {
  const html = classifyResponseBody("<html><body>Hi</body></html>", "text/html");
  assert.equal(html.bodyKind, "non-json");
  assert.equal(html.isJson, false);
  assert.equal(html.isStructuredJson, false);

  const text = classifyResponseBody("OK", "text/plain");
  assert.equal(text.bodyKind, "non-json");
  assert.equal(text.isJson, false);
  assert.equal(text.isStructuredJson, false);
});

test("recognizes valid JSON with missing or incorrect content type and flags mismatch", () => {
  const missing = classifyResponseBody('{"ok":true}', "");
  assert.equal(missing.bodyKind, "structured-json");
  assert.equal(missing.isJson, true);
  assert.equal(missing.isStructuredJson, true);
  assert.equal(missing.contentTypeMismatch, true);
  assert.equal(missing.mediaType, "unknown");

  const wrong = classifyResponseBody('{"ok":true}', "text/plain; charset=utf-8");
  assert.equal(wrong.bodyKind, "structured-json");
  assert.equal(wrong.isJson, true);
  assert.equal(wrong.isStructuredJson, true);
  assert.equal(wrong.contentTypeMismatch, true);
  assert.equal(wrong.mediaType, "text/plain");
});

// ── Operation eligibility ────────────────────────────────────────────────────

test("only structured-json responses are eligible for save, compare, and validate", () => {
  const baseline = {
    body: { id: 1 },
    status: 200,
    isStructuredJson: true,
  };
  const ineligible = [
    classifyResponseBody("", "application/json"),
    classifyResponseBody("   ", "text/plain"),
    classifyResponseBody("null", "application/json"),
    classifyResponseBody('"text"', "application/json"),
    classifyResponseBody("123", "application/json"),
    classifyResponseBody("true", "application/json"),
    classifyResponseBody("{broken", "application/json"),
    classifyResponseBody("<p>hello</p>", "text/html"),
  ];

  for (const classified of ineligible) {
    const elig = getOperationEligibility({
      resp: { ...classified, status: 200 },
      liveBaseline: baseline,
      sameSelectedUrl: true,
    });
    assert.equal(elig.canSaveBaseline, false, `Save should be disabled for ${classified.bodyKind}`);
    assert.equal(elig.canCompareWithBaseline, false, `Compare should be disabled for ${classified.bodyKind}`);
    assert.equal(elig.canValidate, false, `Validate should be disabled for ${classified.bodyKind}`);
    assert.equal(elig.canGenerateSchema, false);
    assert.ok(elig.baselineSaveDisabledReason);
    assert.ok(elig.compareDisabledReason);
  }

  const valid = classifyResponseBody('{"id":2}', "application/json");
  const elig = getOperationEligibility({
    resp: { ...valid, status: 200 },
    liveBaseline: baseline,
    sameSelectedUrl: true,
  });
  assert.equal(elig.canSaveBaseline, true);
  assert.equal(elig.requiresNon2xxConfirmation, false);
  assert.equal(elig.canCompareWithBaseline, true);
  assert.equal(elig.canValidate, true);
  assert.equal(elig.canGenerateSchema, true);
});

test("non-2xx structured JSON remains comparable but requires confirmation to save", () => {
  const classified = classifyResponseBody('{"error":"not found"}', "application/json");
  const baseline = { body: { id: 1 }, status: 200, isStructuredJson: true };

  const elig = getOperationEligibility({
    resp: { ...classified, status: 404 },
    liveBaseline: baseline,
    sameSelectedUrl: true,
  });
  assert.equal(elig.isTargetNon2xx, true);
  assert.equal(elig.canSaveBaseline, true);
  assert.equal(elig.requiresNon2xxConfirmation, true);
  assert.equal(elig.canCompareWithBaseline, true);
  assert.equal(elig.canValidate, true);
});

// ── HTTP status comparison ───────────────────────────────────────────────────

test("compareHttpStatus reports 2xx vs non-2xx and status changes independently", () => {
  const changed = compareHttpStatus(200, 500);
  assert.equal(changed.baselineStatus, 200);
  assert.equal(changed.currentStatus, 500);
  assert.equal(changed.baselineIs2xx, true);
  assert.equal(changed.currentIs2xx, false);
  assert.equal(changed.statusChanged, true);
  assert.equal(changed.category, "non-2xx");

  const unchanged = compareHttpStatus(200, 200);
  assert.equal(unchanged.statusChanged, false);
  assert.equal(unchanged.currentIs2xx, true);
  assert.equal(unchanged.category, "2xx");
});

// ── Safe backend API response parsing ────────────────────────────────────────

test("parseApiResponse handles successful JSON backend response", async () => {
  const parsed = await parseApiResponse(
    mockResponse({
      ok: true,
      status: 200,
      statusText: "OK",
      body: '{"success":true,"status":404,"body":"{\\"error\\":\\"missing\\"}"}',
    }),
  );
  assert.equal(parsed.ok, true);
  assert.equal(parsed.isJson, true);
  assert.equal(parsed.data.success, true);
  // Proxy returned 200 while target returned 404
  assert.equal(parsed.status, 200);
  assert.equal(parsed.data.status, 404);
});

test("parseApiResponse preserves JSON backend error details", async () => {
  const parsed = await parseApiResponse(
    mockResponse({
      ok: false,
      status: 400,
      statusText: "Bad Request",
      body: '{"success":false,"error":"DNS lookup failed"}',
    }),
  );
  assert.equal(parsed.ok, false);
  assert.equal(parsed.status, 400);
  assert.equal(parsed.isJson, true);
  assert.equal(parsed.data.error, "DNS lookup failed");
});

test("parseApiResponse turns non-JSON HTML and plain-text backend errors into HTTP messages", async () => {
  const htmlErr = await parseApiResponse(
    mockResponse({
      ok: false,
      status: 502,
      statusText: "Bad Gateway",
      body: "<html><body>502 Bad Gateway</body></html>",
    }),
  );
  assert.equal(htmlErr.ok, false);
  assert.equal(htmlErr.isJson, false);
  assert.match(htmlErr.data.error, /HTTP 502 Bad Gateway/);
  assert.doesNotMatch(htmlErr.data.error, /<html>|SyntaxError/i);

  const textErr = await parseApiResponse(
    mockResponse({
      ok: false,
      status: 503,
      statusText: "Service Unavailable",
      body: "Upstream unavailable",
    }),
  );
  assert.equal(textErr.ok, false);
  assert.match(textErr.data.error, /HTTP 503 Service Unavailable: Upstream unavailable/);
});

test("parseApiResponse turns empty backend error body into clear HTTP message", async () => {
  const emptyErr = await parseApiResponse(
    mockResponse({
      ok: false,
      status: 504,
      statusText: "Gateway Timeout",
      body: "",
    }),
  );
  assert.equal(emptyErr.ok, false);
  assert.equal(emptyErr.isJson, false);
  assert.match(emptyErr.data.error, /HTTP 504 Gateway Timeout/);
  assert.match(emptyErr.data.error, /empty response body/i);
});

// ── Pretty / Raw response display resolution ─────────────────────────────────

test("resolveResponseDisplay returns exact verbatim body in Raw mode for structured JSON", () => {
  const raw = '{\r\n  "amount": 1.00,  "label": "\\u0041"\r\n}';
  const classification = classifyResponseBody(raw, "application/json");

  const rawView = resolveResponseDisplay({ classification, viewMode: "raw" });
  assert.equal(rawView.supportsToggle, true);
  assert.equal(rawView.mode, "raw");
  assert.equal(rawView.text, raw);

  const prettyView = resolveResponseDisplay({
    classification,
    viewMode: "pretty",
  });
  assert.equal(prettyView.supportsToggle, true);
  assert.equal(prettyView.mode, "pretty");
  assert.equal(prettyView.text, JSON.stringify(classification.parsed, null, 2));
});

test("resolveResponseDisplay disables toggle and preserves existing view for non-structured responses", () => {
  const primitive = classifyResponseBody("null", "application/json");
  const primDisplay = resolveResponseDisplay({
    classification: primitive,
    viewMode: "raw",
  });
  assert.equal(primDisplay.supportsToggle, false);
  assert.equal(primDisplay.text, "null");

  const malformed = classifyResponseBody('{"bad": ', "application/json");
  const malformedDisplay = resolveResponseDisplay({
    classification: malformed,
    viewMode: "pretty",
  });
  assert.equal(malformedDisplay.supportsToggle, false);
  assert.equal(malformedDisplay.text, '{"bad": ');

  const plain = classifyResponseBody("hello\n  world", "text/plain");
  const plainDisplay = resolveResponseDisplay({
    classification: plain,
    viewMode: "pretty",
  });
  assert.equal(plainDisplay.supportsToggle, false);
  assert.equal(plainDisplay.text, "hello\n  world");

  const empty = classifyResponseBody("   ", "application/json");
  const emptyDisplay = resolveResponseDisplay({
    classification: empty,
    viewMode: "pretty",
  });
  assert.equal(emptyDisplay.supportsToggle, false);
  assert.equal(emptyDisplay.text, "   ");
});
