import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import tls from "node:tls";
import http from "node:http";
import https from "node:https";

const MAX_RESPONSE_BYTES = 1 * 1024 * 1024;
const TIMEOUT_MS = 10_000;
const MAX_REDIRECTS = 5;
const STRIPPED_HEADERS = new Set([
  "set-cookie", "cookie", "authorization", "proxy-authorization",
  "www-authenticate", "proxy-authenticate",
]);

function ipv4Number(address) {
  if (isIP(address) !== 4) return null;
  return address.split(".").reduce((value, part) => (value << 8n) | BigInt(part), 0n);
}

function inCidr(address, network, prefix) {
  const shift = BigInt(32 - prefix);
  return (address >> shift) === (network >> shift);
}

function isPrivateIPv4(ip) {
  const value = ipv4Number(ip);
  if (value === null) return true;
  const ranges = [
    ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10],
    ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
    ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24],
    ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24],
    ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
  ];
  return ranges.some(([network, prefix]) => inCidr(value, ipv4Number(network), prefix));
}

function ipv6Number(ip) {
  if (isIP(ip) !== 6 || ip.includes("%")) return null;
  let address = ip.toLowerCase();
  let ipv4Tail = null;
  const dotted = address.match(/(?:^|:)(\d+\.\d+\.\d+\.\d+)$/);
  if (dotted) {
    ipv4Tail = ipv4Number(dotted[1]);
    if (ipv4Tail === null) return null;
    address = address.slice(0, -dotted[1].length) +
      `${Number((ipv4Tail >> 16n) & 0xffffn).toString(16)}:${Number(ipv4Tail & 0xffffn).toString(16)}`;
  }
  const halves = address.split("::");
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(":") : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missing = 8 - left.length - right.length;
  if ((halves.length === 1 && missing !== 0) || (halves.length === 2 && missing < 1)) return null;
  const groups = [...left, ...Array(missing).fill("0"), ...right];
  if (groups.length !== 8 || groups.some((group) => !/^[\da-f]{1,4}$/.test(group))) return null;
  return groups.reduce((value, group) => (value << 16n) | BigInt(`0x${group}`), 0n);
}

function inIPv6Cidr(address, network, prefix) {
  const shift = BigInt(128 - prefix);
  return (address >> shift) === (network >> shift);
}

function isPrivateIPv6(ip) {
  const value = ipv6Number(ip);
  if (value === null) return true;

  // DNS64 resolvers can synthesize AAAA answers from the RFC 6052 well-known
  // prefix. Apply the IPv4 policy to the embedded destination before allowing
  // this globally reachable translation prefix.
  const nat64Prefix = ipv6Number("64:ff9b::");
  if (inIPv6Cidr(value, nat64Prefix, 96)) {
    const embeddedIPv4 = value & 0xffffffffn;
    const address = [24n, 16n, 8n, 0n]
      .map((shift) => Number((embeddedIPv4 >> shift) & 255n))
      .join(".");
    return isPrivateIPv4(address);
  }

  // IPv4-mapped addresses inherit the IPv4 destination policy.
  if ((value >> 32n) === 0xffffn) {
    const v4 = value & 0xffffffffn;
    return isPrivateIPv4([24n, 16n, 8n, 0n].map((shift) => Number((v4 >> shift) & 255n)).join("."));
  }

  // Only global unicast is eligible. This excludes unspecified, loopback,
  // IPv4-compatible, ULA, link-local, multicast, and other special ranges.
  if (!inIPv6Cidr(value, ipv6Number("2000::"), 3)) return true;
  // Conservative exclusions for protocol assignments, 6to4 and documentation.
  return [
    ["2001::", 23], ["2002::", 16], ["2001:db8::", 32], ["3fff::", 20],
  ].some(([network, prefix]) => inIPv6Cidr(value, ipv6Number(network), prefix));
}

/** Returns true for loopback, private, link-local, multicast, and reserved IPs. */
export function isPrivateIP(ip) {
  const value = String(ip).replace(/^\[|\]$/g, "");
  const family = isIP(value);
  if (family === 4) return isPrivateIPv4(value);
  if (family === 6) return isPrivateIPv6(value);
  return true;
}

/** Validates a URL string and returns a URL object. Throws on invalid input. */
export function validateUrl(urlString) {
  if (typeof urlString !== "string" || urlString.trim().length === 0) throw new Error("A URL is required.");
  let parsed;
  try { parsed = new URL(urlString); } catch { throw new Error("Invalid URL format."); }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") throw new Error("Only http: and https: URLs are allowed.");
  if (parsed.username || parsed.password) throw new Error("URLs with embedded credentials are not allowed.");
  if (!parsed.hostname || parsed.hostname.includes("%")) throw new Error("URL must include a valid hostname.");
  return parsed;
}

function normalizedHostname(hostname) {
  return hostname.startsWith("[") && hostname.endsWith("]") ? hostname.slice(1, -1) : hostname;
}

async function resolveAndValidate(hostname, lookupFn = lookup) {
  const normalized = normalizedHostname(hostname);
  let results;
  try {
    if (isIP(normalized)) results = [{ address: normalized, family: isIP(normalized) }];
    else results = await lookupFn(normalized, { all: true, verbatim: true });
  } catch (err) {
    if (err.code === "ENOTFOUND") throw new Error(`DNS lookup failed: hostname "${hostname}" could not be resolved.`);
    throw new Error(`DNS lookup failed: ${err.message}`);
  }
  if (!Array.isArray(results) || results.length === 0) throw new Error(`DNS lookup failed: hostname "${hostname}" returned no addresses.`);
  if (results.some(({ address }) => isPrivateIP(address))) {
    throw new Error("Requests to private, loopback, or reserved IP addresses are not allowed.");
  }
  // singleRequest connects to this vetted literal address, so a later DNS
  // change cannot redirect the socket to an unvalidated destination.
  return results[0].address;
}

function filterHeaders(raw) {
  const safe = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!STRIPPED_HEADERS.has(key.toLowerCase())) safe[key] = value;
  }
  return safe;
}

/** Internal request primitive, exported to allow focused local-server tests. */
export function singleRequest(url, ip, { timeoutMs = TIMEOUT_MS, maxResponseBytes = MAX_RESPONSE_BYTES } = {}) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (fn, val) => { if (!settled) { settled = true; clearTimeout(timer); fn(val); } };
    const transport = url.protocol === "https:" ? https : http;
    const originalHostname = normalizedHostname(url.hostname);
    const opts = {
      hostname: ip,
      family: isIP(ip),
      port: Number(url.port) || (url.protocol === "https:" ? 443 : 80),
      path: url.pathname + url.search,
      method: "GET",
      headers: { Host: url.host, "User-Agent": "ResponseRadar/1.0", Accept: "application/json, text/plain, */*" },
    };
    if (url.protocol === "https:") {
      if (!isIP(originalHostname)) opts.servername = originalHostname;
      opts.checkServerIdentity = (_serverName, certificate) => tls.checkServerIdentity(originalHostname, certificate);
    }

    const timer = setTimeout(() => { req.destroy(); finish(reject, new Error(`Request timed out after ${timeoutMs / 1000} seconds.`)); }, timeoutMs);
    const req = transport.request(opts, (res) => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
        res.resume();
        return finish(resolve, { redirect: true, location: res.headers.location });
      }
      const chunks = [];
      let bytes = 0;
      res.on("data", (chunk) => {
        bytes += chunk.length;
        if (bytes > maxResponseBytes) { res.destroy(); return finish(reject, new Error("Response exceeds the maximum allowed size of 1 MB.")); }
        chunks.push(chunk);
      });
      res.on("end", () => finish(resolve, {
        redirect: false, status: res.statusCode, statusText: res.statusMessage,
        headers: filterHeaders(res.headers), contentType: res.headers["content-type"] || "unknown",
        body: Buffer.concat(chunks).toString("utf-8"), size: bytes, elapsed: 0,
      }));
      res.on("error", (err) => finish(reject, err));
    });

    req.on("error", (err) => {
      if (err.code === "ECONNREFUSED") finish(reject, new Error("Connection refused by the remote server."));
      else if (err.code === "ECONNRESET") finish(reject, new Error("Connection was reset by the remote server."));
      else if (err.code === "ENOTFOUND") finish(reject, new Error("DNS lookup failed."));
      else finish(reject, new Error(`Request failed: ${err.message}`));
    });
    req.end();
  });
}

/** Fetches a URL with SSRF protection, timeout, size limits, and safe redirects. */
export async function executeLiveRequest(urlString, { lookupFn = lookup, requestFn = singleRequest } = {}) {
  let url = validateUrl(urlString);
  let ip = await resolveAndValidate(url.hostname, lookupFn);
  const t0 = Date.now();

  for (let i = 0; i <= MAX_REDIRECTS; i++) {
    const response = await requestFn(url, ip);
    if (!response.redirect) { response.elapsed = Date.now() - t0; return response; }
    let next;
    try { next = new URL(response.location, url.href); } catch { throw new Error("Redirect location is malformed."); }
    url = validateUrl(next.href);
    ip = await resolveAndValidate(url.hostname, lookupFn);
  }
  throw new Error(`Too many redirects (maximum ${MAX_REDIRECTS}).`);
}
