import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

/** IPv4 range check on a 32-bit host-order integer. */
function isPrivateV4(n: number): boolean {
  const a = (n >>> 24) & 0xff;
  const b = (n >>> 16) & 0xff;
  return (
    a === 0 || // "this" network / 0.0.0.0
    a === 10 || // RFC1918
    a === 127 || // loopback
    (a === 100 && b >= 64 && b <= 127) || // CGNAT
    (a === 169 && b === 254) || // link-local incl. cloud metadata
    (a === 172 && b >= 16 && b <= 31) || // RFC1918
    (a === 192 && b === 168) || // RFC1918
    a >= 224 // multicast + reserved
  );
}

/** Expands an IPv6 literal (including a dotted-quad tail such as
 * `::ffff:127.0.0.1`) into 8 16-bit groups; null when not valid IPv6. */
function parseIpv6Groups(ip: string): number[] | null {
  const seg = (s: string): number[] | null => {
    if (/^[\da-fA-F]{1,4}$/.test(s)) return [Number.parseInt(s, 16)];
    const v4 = s.match(/^(\d{1,3}(?:\.\d{1,3}){3})$/);
    if (!v4) return null;
    const o = v4[1].split(".").map(Number);
    return o.some((x) => x > 255) ? null : [((o[0] << 8) | o[1]) >>> 0, ((o[2] << 8) | o[3]) >>> 0];
  };
  const side = (s: string): number[] | null => {
    if (s === "") return [];
    const parts = s.split(":").map(seg);
    if (parts.some((p) => p === null)) return null;
    return parts.flat() as number[];
  };
  const halves = ip.split("::");
  if (halves.length > 2) return null;
  const left = side(halves[0]);
  const right = halves.length === 2 ? side(halves[1]) : [];
  if (!left || !right) return null;
  if (halves.length === 2) {
    if (left.length + right.length > 7) return null;
    return [...left, ...new Array(8 - left.length - right.length).fill(0), ...right];
  }
  return left.length === 8 ? left : null;
}

/** True for every address a server fetch must never be pointed at: loopback,
 * RFC1918, CGNAT, link-local (incl. cloud metadata), multicast/reserved,
 * unspecified — checked NUMERICALLY, because WHATWG URL canonicalization turns
 * `[::ffff:169.254.169.254]` into hex `[::ffff:a9fe:a9fe]` (string matching
 * misses it and dual-stack kernels dial the embedded IPv4). Also covers
 * mapped/compatible IPv4, ULA, the full fe80::/10, NAT64, 6to4 and Teredo. */
export function isPrivateAddress(ip: string): boolean {
  if (isIP(ip) === 4) {
    const o = ip.split(".").map(Number);
    return isPrivateV4(((o[0] << 24) | (o[1] << 16) | (o[2] << 8) | o[3]) >>> 0);
  }
  const groups = parseIpv6Groups(ip);
  if (!groups) return true; // unparseable address: fail closed
  if (groups.every((g) => g === 0)) return true; // ::
  if (groups.slice(0, 7).every((g) => g === 0) && groups[7] === 1) return true; // ::1
  const u32 = (hi: number, lo: number) => (((hi << 16) | lo) >>> 0);
  // ::ffff:0:0/96 mapped and deprecated ::/96 compatible — recurse on the IPv4.
  if (groups.slice(0, 5).every((g) => g === 0) && (groups[5] === 0xffff || groups[5] === 0)) {
    return isPrivateV4(u32(groups[6], groups[7]));
  }
  if ((groups[0] & 0xfe00) === 0xfc00) return true; // fc00::/7 unique-local
  if ((groups[0] & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
  if (groups[0] === 0x64 && groups[1] === 0xff9b && groups.slice(2, 6).every((g) => g === 0)) {
    return isPrivateV4(u32(groups[6], groups[7])); // 64:ff9b::/96 NAT64
  }
  if (groups[0] === 0x2002) return isPrivateV4(u32(groups[1], groups[2])); // 6to4
  if (groups[0] === 0x2001 && groups[1] === 0) {
    const teredoServer = u32(groups[2], groups[3]);
    const teredoClient = u32(~groups[4] & 0xffff, ~groups[5] & 0xffff);
    return isPrivateV4(teredoServer) || isPrivateV4(teredoClient);
  }
  if ((groups[0] & 0xff00) === 0xff00) return true; // ff00::/8 multicast
  return false;
}

/** Dev servers legitimately target loopback providers (scripts/mock-provider.cjs,
 * local Ollama); production never gets the bypass unless the self-hosted deploy
 * opts in explicitly (e.g. Next in Docker reaching an on-host provider). */
const allowInternal =
  process.env.NODE_ENV === "development" || process.env.JARVIS_ALLOW_PRIVATE_URLS === "1";

/** Rejects non-http(s) URLs and hosts that resolve to internal addresses.
 * Unresolvable hosts pass through — fetch fails on them anyway, and failing
 * closed here would turn a provider DNS blip into a bogus "blocked" error.
 * Known limitation: the rebinding TOCTOU window between this lookup and
 * fetch's own resolution is NOT closed (closing it needs an undici dispatcher
 * with a connect-time lookup validator — deliberately not added for this
 * single-user app). */
export async function assertPublicUrl(raw: string | URL): Promise<URL> {
  const url = new URL(raw);
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error(`blocked URL scheme: ${url.protocol}`);
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (!allowInternal && (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".internal"))) {
    throw new Error(`blocked internal host: ${host}`);
  }
  const addresses = isIP(host)
    ? [host]
    : (await lookup(host, { all: true }).catch(() => [])).map((a) => a.address);
  if (!allowInternal && addresses.length && addresses.some(isPrivateAddress)) {
    throw new Error(`blocked internal host: ${host}`);
  }
  return url;
}

/** fetch() for model- or user-chosen URLs: public hosts only (checked again on
 * every redirect hop; Authorization/Cookie are stripped when a redirect
 * crosses origins, and 301/302/303 downgrade a POST to GET), bounded
 * redirects and timeout. Response bodies are the caller's to read (see
 * readBodyBytes for size-capped downloads). */
export async function safeFetch(
  raw: string | URL,
  init: { method?: string; body?: string; headers?: HeadersInit; timeoutMs?: number; maxRedirects?: number } = {},
): Promise<Response> {
  const { method, body, timeoutMs = 15_000, maxRedirects = 5 } = init;
  const headers = init.headers ? new Headers(init.headers) : undefined;
  const signal = AbortSignal.timeout(timeoutMs);
  let url = await assertPublicUrl(raw);
  let hopMethod = method;
  let hopBody = body;
  for (let hop = 0; ; hop++) {
    const res = await fetch(url, { method: hopMethod, body: hopBody, headers, signal, redirect: "manual" });
    const location = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && location) {
      if (hop >= maxRedirects) throw new Error("too many redirects");
      const next = await assertPublicUrl(new URL(location, url));
      if (next.origin !== url.origin) {
        headers?.delete("authorization");
        headers?.delete("cookie");
      }
      if (
        (res.status === 301 || res.status === 302 || res.status === 303) &&
        hopMethod &&
        hopMethod !== "GET" &&
        hopMethod !== "HEAD"
      ) {
        hopMethod = "GET";
        hopBody = undefined;
        headers?.delete("content-type");
      }
      url = next;
      continue;
    }
    return res;
  }
}

/** safeFetch + text body, capped (an oversized body truncates — JSON endpoints
 * fail their parse instead of ballooning memory). */
export async function safeFetchText(
  raw: string | URL,
  init: { method?: string; body?: string; headers?: HeadersInit; timeoutMs?: number; maxBytes?: number; maxRedirects?: number } = {},
): Promise<{ res: Response; text: string }> {
  const res = await safeFetch(raw, init);
  return { res, text: await readBodyText(res, init.maxBytes ?? 2_000_000) };
}

/** Full body as text, capped (over-cap truncates). */
async function readBodyText(res: Response, maxBytes: number): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let total = 0;
  let out = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      break;
    }
    out += decoder.decode(value, { stream: true });
  }
  return out + decoder.decode();
}

/** Full body as bytes. Throws when the body is empty or exceeds maxBytes —
 * callers persist the result as a successful generation, so truncated or
 * empty media must fail loudly instead of being stored as corrupt. */
export async function readBodyBytes(res: Response, maxBytes: number): Promise<Buffer> {
  if (!res.body) throw new Error("Download returned no body");
  const reader = res.body.getReader();
  const chunks: Buffer[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (total + value.byteLength > maxBytes) {
      await reader.cancel();
      throw new Error(`Download exceeded the ${maxBytes}-byte limit`);
    }
    total += value.byteLength;
    chunks.push(Buffer.from(value));
  }
  const buf = Buffer.concat(chunks);
  if (buf.length === 0) throw new Error("Download returned an empty body");
  return buf;
}
