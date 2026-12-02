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

/** Dev servers legitimately target loopback providers (scripts/mock-provider.cjs,
 * local Ollama); production never gets the bypass unless the self-hosted deploy
 * opts in explicitly (e.g. Next in Docker reaching an on-host provider). */
const allowInternal =
  process.env.NODE_ENV === "development" || process.env.JARVIS_ALLOW_PRIVATE_URLS === "1";

/** Rejects non-http(s) URLs and hosts that resolve to internal addresses.
 * Unresolvable hosts pass through — fetch fails on them anyway, and failing
 * closed here would turn a provider DNS blip into a bogus "blocked" error. */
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
 * every redirect hop), bounded redirects and timeout. Supports the method/body
 * the provider APIs need; response bodies are the caller's to read (see
 * readBodyBytes for size-capped downloads). */
export async function safeFetch(
  raw: string | URL,
  init: { method?: string; body?: string; headers?: HeadersInit; timeoutMs?: number; maxRedirects?: number } = {},
): Promise<Response> {
  const { method, body, headers, timeoutMs = 15_000, maxRedirects = 5 } = init;
  const signal = AbortSignal.timeout(timeoutMs);
  let url = await assertPublicUrl(raw);
  for (let hop = 0; ; hop++) {
    const res = await fetch(url, { method, body, headers, signal, redirect: "manual" });
    const location = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && location) {
      if (hop >= maxRedirects) throw new Error("too many redirects");
      url = await assertPublicUrl(new URL(location, url));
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

/** Full body as bytes, capped (over-cap truncates — callers treat short media
 * as corrupt). For provider-returned downloads: images, video content. */
export async function readBodyBytes(res: Response, maxBytes: number): Promise<Buffer> {
  if (!res.body) return Buffer.alloc(0);
  const reader = res.body.getReader();
  const chunks: Buffer[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      break;
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks);
}
