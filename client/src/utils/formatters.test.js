import assert from "node:assert/strict";
import test from "node:test";
import { buildSaveOperationKey } from "../features/live-api/hooks/baselineSaveGuard.js";
import { normalizeUrl } from "./formatters.js";

test("1. Identical URL returns identical identity", () => {
  const url = "https://jsonplaceholder.typicode.com/users/1";
  assert.equal(normalizeUrl(url), normalizeUrl(url));
  assert.equal(normalizeUrl(`  ${url}  `), url);
});

test("2. Hostname and scheme case differences are normalized", () => {
  assert.equal(
    normalizeUrl("HTTPS://JSONPlaceholder.Typicode.COM/users/1"),
    "https://jsonplaceholder.typicode.com/users/1",
  );
  // Path case remains significant
  assert.notEqual(
    normalizeUrl("https://api.example.com/Users/1"),
    normalizeUrl("https://api.example.com/users/1"),
  );
});

test("3. Default HTTPS port (443) is normalized", () => {
  assert.equal(
    normalizeUrl("https://api.example.com:443/users/1"),
    normalizeUrl("https://api.example.com/users/1"),
  );
});

test("4. Default HTTP port (80) is normalized", () => {
  assert.equal(
    normalizeUrl("http://api.example.com:80/users/1"),
    normalizeUrl("http://api.example.com/users/1"),
  );
});

test("5. HTTP and HTTPS remain different", () => {
  assert.notEqual(
    normalizeUrl("http://api.example.com/users/1"),
    normalizeUrl("https://api.example.com/users/1"),
  );
});

test("6. Different hostnames remain different", () => {
  assert.notEqual(
    normalizeUrl("https://api.example.com/users/1"),
    normalizeUrl("https://other.example.com/users/1"),
  );
});

test("7. Different non-default ports remain different", () => {
  assert.notEqual(
    normalizeUrl("https://api.example.com:8443/users/1"),
    normalizeUrl("https://api.example.com:9443/users/1"),
  );
  assert.notEqual(
    normalizeUrl("https://api.example.com:8443/users/1"),
    normalizeUrl("https://api.example.com/users/1"),
  );
});

test("8. Different resource paths remain different", () => {
  assert.notEqual(
    normalizeUrl("https://jsonplaceholder.typicode.com/users/1"),
    normalizeUrl("https://jsonplaceholder.typicode.com/posts/1"),
  );
});

test("9. Query parameter values and order remain significant", () => {
  assert.notEqual(
    normalizeUrl("https://api.example.com/users/1?active=true"),
    normalizeUrl("https://api.example.com/users/1?active=false"),
  );
  assert.notEqual(
    normalizeUrl("https://api.example.com/users?a=1&b=2"),
    normalizeUrl("https://api.example.com/users?b=2&a=1"),
  );
});

test("10. Missing query parameters remain distinguishable", () => {
  assert.notEqual(
    normalizeUrl("https://jsonplaceholder.typicode.com/comments"),
    normalizeUrl("https://jsonplaceholder.typicode.com/comments?postId=1"),
  );
});

test("11. Repeated query parameters are preserved", () => {
  const repeated = "https://api.example.com/items?tag=a&tag=b";
  assert.equal(normalizeUrl(repeated), repeated);
  assert.notEqual(
    normalizeUrl(repeated),
    normalizeUrl("https://api.example.com/items?tag=a"),
  );
});

test("12. Empty query values are preserved", () => {
  assert.equal(
    normalizeUrl("https://api.example.com/items?filter="),
    "https://api.example.com/items?filter=",
  );
  assert.notEqual(
    normalizeUrl("https://api.example.com/items?filter="),
    normalizeUrl("https://api.example.com/items"),
  );
});

test("13. Fragments are removed from endpoint identity while trailing slashes stay intact", () => {
  assert.equal(
    normalizeUrl("https://jsonplaceholder.typicode.com/users/1#profile"),
    normalizeUrl("https://jsonplaceholder.typicode.com/users/1"),
  );
  assert.equal(
    normalizeUrl("https://api.example.com/users/1/?page=2#top"),
    "https://api.example.com/users/1/?page=2",
  );
});

test("14. Non-root trailing path slashes remain distinct while root URLs match", () => {
  assert.notEqual(
    normalizeUrl("https://api.example.com/users"),
    normalizeUrl("https://api.example.com/users/"),
  );
  assert.notEqual(
    normalizeUrl("https://jsonplaceholder.typicode.com/users/1/"),
    normalizeUrl("https://jsonplaceholder.typicode.com/users/1"),
  );
  assert.notEqual(
    normalizeUrl("https://api.example.com/users/"),
    normalizeUrl("https://api.example.com/users//"),
  );
  assert.equal(
    normalizeUrl("https://api.example.com"),
    normalizeUrl("https://api.example.com/"),
  );
});

test("15. Trailing slash before query string remains distinct", () => {
  assert.notEqual(
    normalizeUrl("https://api.example.com/users/?page=1"),
    normalizeUrl("https://api.example.com/users?page=1"),
  );
  assert.equal(
    normalizeUrl("https://jsonplaceholder.typicode.com/posts/?userId=1"),
    "https://jsonplaceholder.typicode.com/posts/?userId=1",
  );
});

test("16. Trailing slashes inside query values are NOT removed", () => {
  assert.equal(
    normalizeUrl("https://api.example.com/users/?next=/"),
    "https://api.example.com/users/?next=/",
  );
  assert.notEqual(
    normalizeUrl("https://api.example.com/users/?next=/"),
    normalizeUrl("https://api.example.com/users/?next="),
  );
});

test("17. Encoded path components remain safe and distinct", () => {
  assert.equal(
    normalizeUrl("https://api.example.com/files/hello%20world"),
    "https://api.example.com/files/hello%20world",
  );
  assert.notEqual(
    normalizeUrl("https://api.example.com/files/a%2Fb"),
    normalizeUrl("https://api.example.com/files/a/b"),
  );
});

test("18. Invalid and non-string URLs fail safely without throwing", () => {
  assert.equal(normalizeUrl(""), "");
  assert.equal(normalizeUrl("   "), "");
  assert.equal(normalizeUrl(null), "");
  assert.equal(normalizeUrl(undefined), "");
  assert.equal(normalizeUrl(42), "");
  assert.equal(normalizeUrl("not a url"), "not a url");
  assert.equal(normalizeUrl("relative/path/"), "relative/path/");
});

test("19. baselineSaveGuard keys stay consistent through normalizeUrl()", () => {
  const keyNoSlash = buildSaveOperationKey({
    contractId: null,
    normalizedUrl: normalizeUrl("https://api.example.com/users"),
  });
  const keyWithSlash = buildSaveOperationKey({
    contractId: null,
    normalizedUrl: normalizeUrl("https://api.example.com/users/"),
  });
  const keyWithHashA = buildSaveOperationKey({
    contractId: null,
    normalizedUrl: normalizeUrl("https://api.example.com/users#a"),
  });
  const keyWithHashB = buildSaveOperationKey({
    contractId: null,
    normalizedUrl: normalizeUrl("https://api.example.com/users#b"),
  });
  const keyRootNoSlash = buildSaveOperationKey({
    contractId: null,
    normalizedUrl: normalizeUrl("https://API.Example.com:443"),
  });
  const keyRootSlash = buildSaveOperationKey({
    contractId: null,
    normalizedUrl: normalizeUrl("https://api.example.com/"),
  });

  assert.notEqual(keyNoSlash, keyWithSlash);
  assert.equal(keyWithHashA, keyWithHashB);
  assert.equal(keyNoSlash, keyWithHashA);
  assert.equal(keyRootNoSlash, keyRootSlash);
});
