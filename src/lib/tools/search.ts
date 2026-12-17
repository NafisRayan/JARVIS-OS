import { search, SafeSearchType } from "duck-duck-scrape";
import { safeFetchText } from "@/lib/safe-fetch";

export type SearchResult = {
  title: string;
  url: string;
  description: string;
};

const FETCH_TIMEOUT_MS = 10_000;
const SCRAPE_ATTEMPTS = 3;
// Jittered backoff after rate-limit/429/5xx-class failures (the scraping
// client's "anomaly" blocks count too), capped so a fully rate-limited call
// adds at most ~3s of waiting before the error surfaces.
const BACKOFF_MIN_MS = 500;
const BACKOFF_MAX_MS = 1_500;
const BACKOFF_BUDGET_MS = 3_000;

// Results are cached per normalized query for 10 minutes, evicted in
// insertion order past 100 entries. Only non-empty result sets are cached:
// an anomaly block can parse as empty, and pinning that as "no hits" for 10
// minutes would be worse than re-asking. fetchPageText is deliberately never
// cached — page content must stay fresh.
const SEARCH_CACHE_TTL_MS = 10 * 60 * 1_000;
const SEARCH_CACHE_MAX_ENTRIES = 100;

type CacheEntry = { results: SearchResult[]; expiresAt: number };
const searchCache = new Map<string, CacheEntry>();

function normalizeCacheKey(query: string): string {
  return query.trim().toLowerCase().replace(/\s+/g, " ");
}

function cacheGet(key: string): SearchResult[] | null {
  const entry = searchCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    searchCache.delete(key);
    return null;
  }
  return entry.results;
}

function cacheSet(key: string, results: SearchResult[]): void {
  if (!results.length) return;
  if (searchCache.size >= SEARCH_CACHE_MAX_ENTRIES && !searchCache.has(key)) {
    const oldest = searchCache.keys().next().value;
    if (oldest !== undefined) searchCache.delete(oldest);
  }
  searchCache.set(key, { results, expiresAt: Date.now() + SEARCH_CACHE_TTL_MS });
}

/** Test seam: reset the module-level search cache between tests. */
export function __clearSearchCache(): void {
  searchCache.clear();
}

function delay(ms: number): Promise<void> {
  const { promise, resolve } = Promise.withResolvers<void>();
  setTimeout(resolve, ms);
  return promise;
}

/** Rejects unless `p` settles within `ms`. duck-duck-scrape exposes no
 * AbortSignal hook, so its calls are bounded with a race; the direct endpoint
 * fetches use AbortSignal.timeout directly. */
async function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  const { promise: timedOut, reject } = Promise.withResolvers<never>();
  const timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
  // The race loser must never go unhandled: a scraper that rejects AFTER the
  // timer won would crash the process (Node treats unhandled rejections as
  // fatal). The timer's own rejection is disarmed by clearTimeout below.
  p.catch(() => {});
  try {
    return await Promise.race([p, timedOut]);
  } finally {
    clearTimeout(timer);
  }
}

/** Non-OK fallback responses, carrying the status for backoff classification. */
class EndpointStatusError extends Error {
  constructor(
    endpoint: string,
    readonly status: number,
  ) {
    super(`${endpoint} endpoint returned ${status}`);
    this.name = "EndpointStatusError";
  }
}

/** 429/5xx-class endpoint failures — and any scraper error, which is an
 * "anomaly" block by definition — are worth backing off before the next
 * attempt; other failures (e.g. a 403) move on immediately. */
function isRateLimitFailure(err: unknown): boolean {
  if (err instanceof EndpointStatusError) return err.status === 429 || err.status >= 500;
  return true;
}

type KeyedProvider = { provider: "brave" | "tavily"; apiKey: string };

/** Brave Search API (X-Subscription-Token) — OGAM's keyed search option. */
export async function braveSearch(query: string, apiKey: string, limit = 8): Promise<SearchResult[]> {
  const url = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=${Math.min(20, limit)}`;
  const res = await fetch(url, {
    headers: { Accept: "application/json", "X-Subscription-Token": apiKey },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) throw Object.assign(new Error(`Brave search failed (${res.status})`), { status: res.status });
  const data = (await res.json()) as { web?: { results?: Array<{ title?: string; url?: string; description?: string }> } };
  return (data.web?.results ?? []).slice(0, limit).map((r) => ({
    title: r.title ?? "",
    url: r.url ?? "",
    description: stripTags(r.description ?? ""),
  }));
}

/** Tavily search API. */
export async function tavilySearch(query: string, apiKey: string, limit = 8): Promise<SearchResult[]> {
  const res = await fetch("https://api.tavily.com/search", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ query, max_results: Math.min(20, limit), search_depth: "basic" }),
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) throw Object.assign(new Error(`Tavily search failed (${res.status})`), { status: res.status });
  const data = (await res.json()) as { results?: Array<{ title?: string; url?: string; content?: string }> };
  return (data.results ?? []).slice(0, limit).map((r) => ({
    title: r.title ?? "",
    url: r.url ?? "",
    description: (r.content ?? "").slice(0, 400),
  }));
}

async function keyedSearch(trimmed: string, limit: number, keyed: KeyedProvider): Promise<SearchResult[] | null> {
  try {
    const results =
      keyed.provider === "brave"
        ? await braveSearch(trimmed, keyed.apiKey, limit)
        : await tavilySearch(trimmed, keyed.apiKey, limit);
    return results.length ? results : null;
  } catch (err) {
    console.warn(`[search] ${keyed.provider} failed, falling back to DuckDuckGo:`, err instanceof Error ? err.message : err);
    return null;
  }
}

export async function webSearch(query: string, limit = 8, keyed?: KeyedProvider | null): Promise<SearchResult[]> {
  const trimmed = query.trim();
  if (!trimmed) throw new Error("web_search requires a non-empty query");

  const cacheKey = normalizeCacheKey(trimmed);
  const cached = cacheGet(cacheKey);
  if (cached) return cached;

  if (keyed?.apiKey) {
    const results = await keyedSearch(trimmed, limit, keyed);
    if (results) {
      cacheSet(cacheKey, results);
      return results;
    }
  }

  let lastError: unknown;
  let backoffSpentMs = 0;
  const backoffAfterFailure = async (err: unknown): Promise<void> => {
    if (!isRateLimitFailure(err)) return;
    const remaining = BACKOFF_BUDGET_MS - backoffSpentMs;
    if (remaining <= 0) return;
    const wait = Math.min(
      BACKOFF_MIN_MS + Math.floor(Math.random() * (BACKOFF_MAX_MS - BACKOFF_MIN_MS + 1)),
      remaining,
    );
    backoffSpentMs += wait;
    await delay(wait);
  };

  // Search engines index keywords, but the model often phrases queries as
  // questions — Bing's RSS feed returns zero items for "who is X" while the
  // bare keywords return full results. Query the stripped keywords first and
  // keep the raw phrasing as a fallback variant.
  const variants = [...new Set([normalizeQuery(trimmed) || trimmed, trimmed])];

  // Keyless search chain: Bing's RSS feed first (fast, and unlike DuckDuckGo it
  // has no bot wall for server-side fetches), then DuckDuckGo's HTML/lite
  // endpoints, which often answer with an anti-bot challenge instead of results.
  let sawEmptyPage = false;
  for (const variant of variants) {
    for (const fn of [bingRssSearch, htmlSearch, liteSearch, htmlPostSearch]) {
      try {
        const results = await fn(variant, limit);
        if (results.length) {
          cacheSet(cacheKey, results);
          return results;
        }
        sawEmptyPage = true;
      } catch (err) {
        lastError = err;
        await backoffAfterFailure(err);
      }
    }
  }

  // Fallback to duck-duck-scrape with bounded jittered backoff if HTML/lite endpoints fail.
  for (let attempt = 0; attempt < SCRAPE_ATTEMPTS; attempt++) {
    if (attempt > 0) await backoffAfterFailure(lastError);
    try {
      const res = await withTimeout(
        search(trimmed, { safeSearch: SafeSearchType.OFF }),
        FETCH_TIMEOUT_MS,
        "duck-duck-scrape",
      );
      if (res.noResults || !res.results?.length) {
        sawEmptyPage = true;
        break;
      }
      const results = res.results.slice(0, limit).map((r) => ({
        title: r.title,
        url: r.url,
        description: stripTags(r.description ?? ""),
      }));
      cacheSet(cacheKey, results);
      return results;
    } catch (err) {
      lastError = err;
    }
  }

  // Final keyless fallback: DuckDuckGo Instant Answer JSON API.
  try {
    const results = await ddgInstantSearch(trimmed, limit);
    if (results.length) {
      cacheSet(cacheKey, results);
      return results;
    }
    sawEmptyPage = true;
  } catch (err) {
    lastError = err;
  }

  if (sawEmptyPage) return [];

  throw new Error(
    `Web search is temporarily unavailable (the search engine is rate limiting us): ${
      lastError instanceof Error ? lastError.message : "unknown error"
    }`,
  );
}

const DDG_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.9",
};

/** Strips question scaffolding the model wraps around search subjects —
 * "who is Nafis Rayan?" → "Nafis Rayan", "can you look up X" → "X". Only
 * leading phrases are removed (repeatedly, so chains unravel); a query that
 * is pure scaffolding normalizes to the original text. */
function normalizeQuery(query: string): string {
  let q = query.trim().replace(/\s+/g, " ").replace(/[?!.]+$/, "");
  for (;;) {
    const stripped = q.replace(
      /^(?:please\s+|can\s+you\s+|could\s+you\s+|tell\s+me\s+about\s+|look\s+up\s+|search\s+(?:the\s+web\s+)?(?:for|online)\s+|find\s+|who\s+(?:is|are|was|were)\s+|what\s+(?:is|are|was|were)\s+|where\s+is\s+|when\s+(?:is|was|did)\s+|why\s+is\s+|how\s+(?:is|does|do|did)\s+)/i,
      "",
    );
    if (stripped === q) break;
    q = stripped;
  }
  const result = q.trim();
  return result || query.trim();
}

/** Bing web results via its public RSS feed — keyless and bot-wall-free, so it
 * works from server-side fetches where DuckDuckGo serves challenge pages.
 * `mkt=en-US` pins the market; without it region defaults can yield zero hits. */
async function bingRssSearch(query: string, limit: number): Promise<SearchResult[]> {
  const url = `https://www.bing.com/search?q=${encodeURIComponent(query)}&format=rss&mkt=en-US`;
  const res = await fetch(url, {
    headers: { ...DDG_HEADERS, Accept: "application/rss+xml, application/xml, text/xml;q=0.9,*/*;q=0.8" },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) throw new EndpointStatusError("bing-rss", res.status);
  const xml = await res.text();
  const results: SearchResult[] = [];
  const itemRe = /<item>([\s\S]*?)<\/item>/g;
  let m: RegExpExecArray | null;
  while ((m = itemRe.exec(xml)) && results.length < limit) {
    const title = stripTags(xmlTag(m[1], "title"));
    const link = xmlTag(m[1], "link").trim();
    if (!link.startsWith("http") || !title) continue;
    // Phrased queries leak search-portal homepages into the feed ("Google —
    // search the world's information"). They are not web results; dropping
    // them keeps an all-noise feed reading as empty so the fallbacks run.
    try {
      const parsed = new URL(link);
      if (
        /^(?:(?:www|m)\.)?(?:google|bing|duckduckgo|ecosia|yandex)\.[a-z.]{2,}$/i.test(parsed.host) &&
        (parsed.pathname === "/" || parsed.pathname === "")
      ) {
        continue;
      }
    } catch {
      continue;
    }
    results.push({ title, url: link, description: stripTags(xmlTag(m[1], "description")) });
  }
  return results;
}

function xmlTag(xml: string, tag: string): string {
  const m = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(xml);
  if (!m) return "";
  return m[1].replace(/^<!\[CDATA\[/, "").replace(/\]\]>$/, "");
}

/** DuckDuckGo answers blocked bots with HTTP 202 — a 2xx status, so `res.ok`
 * passes — carrying an anti-bot challenge page with zero result anchors. Left
 * unclassified it would parse as a legitimate empty result set, so challenge
 * pages are re-thrown as failures and the next provider runs. The body check
 * needs two corroborating markers: generic words like "captcha" also appear on
 * genuine results pages (a search about anomaly detection), which must not be
 * discarded as blocks. */
function assertNotChallengePage(endpoint: string, status: number, body: string): void {
  const head = body.slice(0, 4000);
  if (
    status === 202 ||
    (/anomaly/i.test(head) && /duckduckgo/i.test(head)) ||
    /verifying your browser|are you a (robot|human)|unusual traffic/i.test(head)
  ) {
    throw new EndpointStatusError(endpoint, status);
  }
}

async function htmlSearch(query: string, limit: number): Promise<SearchResult[]> {
  const encoded = encodeURIComponent(query).replace(/%20/g, "+");
  const res = await fetch(`https://html.duckduckgo.com/html/?q=${encoded}`, {
    headers: DDG_HEADERS,
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) throw new EndpointStatusError("html", res.status);
  const html = await res.text();
  assertNotChallengePage("html", res.status, html);
  return parseDdgHtml(html, limit);
}

async function htmlPostSearch(query: string, limit: number): Promise<SearchResult[]> {
  const res = await fetch("https://html.duckduckgo.com/html/", {
    method: "POST",
    headers: {
      ...DDG_HEADERS,
      "Content-Type": "application/x-www-form-urlencoded",
      Referer: "https://html.duckduckgo.com/",
    },
    body: new URLSearchParams({ q: query }).toString(),
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) throw new EndpointStatusError("html-post", res.status);
  const html = await res.text();
  assertNotChallengePage("html-post", res.status, html);
  return parseDdgHtml(html, limit);
}

function parseDdgHtml(html: string, limit: number): SearchResult[] {
  const results: SearchResult[] = [];
  const linkRe = /<a[^>]+class="[^"]*\bresult__a\b[^"]*"[^>]*>([\s\S]*?)<\/a>/g;
  const snippetRe = /<(?:a|div|span)[^>]+class="[^"]*\bresult__snippet\b[^"]*"[^>]*>([\s\S]*?)<\/(?:a|div|span)>/g;
  const snippets: string[] = [];
  let s: RegExpExecArray | null;
  while ((s = snippetRe.exec(html))) snippets.push(stripTags(s[1]));
  let m: RegExpExecArray | null;
  while ((m = linkRe.exec(html)) && results.length < limit) {
    const hrefMatch = /\bhref="([^"]+)"/.exec(m[0]);
    const url = hrefMatch ? decodeDdgHref(hrefMatch[1]) : null;
    if (!url) continue;
    results.push({
      title: stripTags(m[1]),
      url,
      description: snippets[results.length] ?? "",
    });
  }
  return results;
}

async function liteSearch(query: string, limit: number): Promise<SearchResult[]> {
  const res = await fetch(`https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(query)}`, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
    },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) throw new EndpointStatusError("lite", res.status);
  const html = await res.text();
  assertNotChallengePage("lite", res.status, html);

  const results: SearchResult[] = [];
  const linkRe = /<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
  const snippetRe = /<td[^>]*class="result-snippet"[^>]*>([\s\S]*?)<\/td>/g;
  const snippets: string[] = [];
  let s: RegExpExecArray | null;
  while ((s = snippetRe.exec(html))) snippets.push(stripTags(s[1]));
  let m: RegExpExecArray | null;
  while ((m = linkRe.exec(html)) && results.length < limit) {
    // Result anchors are wrapped redirects; page chrome (menus, pagination) links elsewhere.
    if (!m[1].includes("uddg=")) continue;
    const url = decodeDdgHref(m[1]);
    if (!url) continue;
    results.push({
      title: stripTags(m[2]),
      url,
      description: snippets[results.length] ?? "",
    });
  }
  if (!results.length) return [];
  return results;
}

async function ddgInstantSearch(query: string, limit: number): Promise<SearchResult[]> {
  const url = `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`;
  const res = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": "JARVIS-OS/1.0" },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) throw new EndpointStatusError("ddg-ia", res.status);
  const data = (await res.json()) as {
    Heading?: string;
    AbstractText?: string;
    AbstractURL?: string;
    RelatedTopics?: Array<{ Text?: string; FirstURL?: string }>;
  };
  const results: SearchResult[] = [];
  if (data.AbstractText && data.AbstractURL) {
    results.push({
      title: data.Heading || query,
      url: data.AbstractURL,
      description: data.AbstractText,
    });
  }
  for (const t of data.RelatedTopics ?? []) {
    if (results.length >= limit) break;
    if (t.FirstURL && t.Text) {
      results.push({
        title: t.Text.split(" - ")[0] || t.Text.slice(0, 60),
        url: t.FirstURL,
        description: t.Text,
      });
    }
  }
  return results;
}

function decodeDdgHref(href: string): string | null {
  // html.duckduckgo.com wraps target URLs in /l/?uddg=<urlencoded>
  const m = /[?&]uddg=([^&]+)/.exec(href);
  if (m) return decodeURIComponent(m[1]);
  if (href.startsWith("http")) return href;
  return null;
}

export function stripTags(html: string): string {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export async function fetchPageText(url: string, maxChars = 8000): Promise<string> {
  // The URL comes from the model (possibly steered by page or email content):
  // public hosts only, redirects re-checked, body size capped.
  const { res, text: html } = await safeFetchText(url, {
    headers: { "User-Agent": "Mozilla/5.0 (JARVIS assistant)" },
    timeoutMs: FETCH_TIMEOUT_MS,
  });
  if (!res.ok) throw new Error(`fetch failed: ${res.status} for ${url}`);
  const contentType = res.headers.get("content-type") ?? "";
  if (!contentType.includes("text/")) throw new Error(`unsupported content-type: ${contentType}`);
  const body = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<nav[\s\S]*?<\/nav>/gi, " ")
    .replace(/<footer[\s\S]*?<\/footer>/gi, " ")
    .replace(/<header[\s\S]*?<\/header>/gi, " ");
  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1]?.trim() ?? url;
  const text = stripTags(body).slice(0, maxChars);
  return `# ${title}\n\n${text}`;
}
