import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

/** True for loopback, private, link-local (incl. cloud metadata), CGNAT,
 * unspecified and IPv6 ULA/link-local addresses. */
export function isPrivateAddress(ip: string): boolean {
  const v4 = ip.startsWith("::ffff:") ? ip.slice(7) : ip;
  if (isIP(v4) === 4) {
    const [a, b] = v4.split(".").map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a >= 224
    );
  }
  const v6 = ip.toLowerCase();
  return v6 === "::" || v6 === "::1" || v6.startsWith("fc") || v6.startsWith("fd") || v6.startsWith("fe80");
}

/** Rejects non-http(s) URLs and hosts that resolve to internal addresses. */
export async function assertPublicUrl(raw: string | URL): Promise<URL> {
  const url = new URL(raw);
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error(`blocked URL scheme: ${url.protocol}`);
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".internal")) {
    throw new Error(`blocked internal host: ${host}`);
  }
  const addresses = isIP(host) ? [host] : (await lookup(host, { all: true })).map((a) => a.address);
  if (addresses.some(isPrivateAddress)) throw new Error(`blocked internal host: ${host}`);
  return url;
}

/** fetch() for model- or user-chosen URLs: public hosts only (checked again on
 * every redirect hop), bounded redirects, timeout and response size. */
export async function safeFetchText(
  raw: string,
  init: { headers?: HeadersInit; timeoutMs?: number; maxBytes?: number; maxRedirects?: number } = {},
): Promise<{ res: Response; text: string }> {
  const { headers, timeoutMs = 15_000, maxBytes = 2_000_000, maxRedirects = 5 } = init;
  const signal = AbortSignal.timeout(timeoutMs);
  let url = await assertPublicUrl(raw);
  for (let hop = 0; ; hop++) {
    const res = await fetch(url, { headers, signal, redirect: "manual" });
    const location = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && location) {
      if (hop >= maxRedirects) throw new Error("too many redirects");
      url = await assertPublicUrl(new URL(location, url));
      continue;
    }
    return { res, text: await readCapped(res, maxBytes) };
  }
}

async function readCapped(res: Response, maxBytes: number): Promise<string> {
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
