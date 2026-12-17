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

  // The scraping client is frequently rate-limited ("anomaly" responses), so retry
  // with backoff before giving up.
  for (let attempt = 0; attempt < SCRAPE_ATTEMPTS; attempt++) {
    if (attempt > 0) await backoffAfterFailure(lastError);
    try {
      const res = await withTimeout(
        search(trimmed, { safeSearch: SafeSearchType.OFF }),
        FETCH_TIMEOUT_MS,
        "duck-duck-scrape",
      );
      // An anomaly block frequently parses as an empty result set rather than a
      // thrown error — an empty scrape must not short-circuit: fall through to
      // the direct HTML endpoints, which sit in separate rate-limit pools.
      if (res.noResults || !res.results?.length) break;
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

  // Fallbacks: the lightweight HTML and lite endpoints, parsed directly.
  // An empty result page (no match for the query) is a valid outcome, not an
  // error — but keep falling through, because an anomaly block can also parse
  // as empty. Only if every endpoint errors do we report unavailability; if
  // endpoints respond but every page is empty, the query simply has no hits.
  let sawEmptyPage = false;
  try {
    const results = await htmlSearch(trimmed, limit);
    if (results.length) {
      cacheSet(cacheKey, results);
      return results;
    }
    sawEmptyPage = true;
  } catch (err) {
    lastError = err;
    await backoffAfterFailure(err);
  }
  try {
    const results = await liteSearch(trimmed, limit);
    if (results.length) {
      cacheSet(cacheKey, results);
      return results;
    }
    sawEmptyPage = true;
  } catch (err) {
    lastError = err;
  }

  // Datacenter-friendly fallbacks when DuckDuckGo rate-limits or serves CAPTCHAs.
  for (const fn of [bingSearch, wikipediaSearch, ddgInstantSearch]) {
    try {
      const results = await fn(trimmed, limit);
      if (results.length) {
        cacheSet(cacheKey, results);
        return results;
      }
      sawEmptyPage = true;
    } catch (err) {
      lastError = err;
    }
  }

  if (sawEmptyPage) return [];

  throw new Error(
    `Web search is temporarily unavailable (the search engine is rate limiting us): ${
      lastError instanceof Error ? lastError.message : "unknown error"
    }`,
  );
}

async function htmlSearch(query: string, limit: number): Promise<SearchResult[]> {
  const res = await fetch(
    `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`,
    {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
      },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    },
  );
  if (!res.ok) throw new EndpointStatusError("html", res.status);
  const html = await res.text();

  const results: SearchResult[] = [];
  const linkRe = /<a[^>]+class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
  const snippetRe = /<a[^>]+class="result__snippet"[^>]*>([\s\S]*?)<\/a>/g;
  const snippets: string[] = [];
  let s: RegExpExecArray | null;
  while ((s = snippetRe.exec(html))) snippets.push(stripTags(s[1]));
  let m: RegExpExecArray | null;
  while ((m = linkRe.exec(html)) && results.length < limit) {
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

async function bingSearch(query: string, limit: number): Promise<SearchResult[]> {
  const res = await fetch(`https://www.bing.com/search?q=${encodeURIComponent(query)}&count=${Math.min(20, limit)}`, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
      "Accept-Language": "en-US,en;q=0.9",
    },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) throw new EndpointStatusError("bing", res.status);
  const html = await res.text();
  const results: SearchResult[] = [];
  const blockRe = /<li[^>]+class="[^"]*\bb_algo\b[^"]*"[^>]*>([\s\S]*?)<\/li>/g;
  let b: RegExpExecArray | null;
  while ((b = blockRe.exec(html)) && results.length < limit) {
    const block = b[1];
    const linkMatch = /<h2[^>]*>[\s\S]*?<a[^>]+href="(https?:\/\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/i.exec(block);
    if (!linkMatch) continue;
    const snipMatch = /<div[^>]+class="[^"]*\bb_caption\b[^"]*"[^>]*>[\s\S]*?<p[^>]*>([\s\S]*?)<\/p>/i.exec(block)
      ?? /<p[^>]*>([\s\S]*?)<\/p>/i.exec(block);
    results.push({
      title: stripTags(linkMatch[2]),
      url: linkMatch[1],
      description: stripTags(snipMatch?.[1] ?? ""),
    });
  }
  return results;
}

async function wikipediaSearch(query: string, limit: number): Promise<SearchResult[]> {
  const url = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&format=json&utf8=1&srlimit=${Math.min(10, limit)}`;
  const res = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": "JARVIS-OS/1.0" },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) throw new EndpointStatusError("wikipedia", res.status);
  const data = (await res.json()) as {
    query?: { search?: Array<{ title?: string; snippet?: string }> };
  };
  return (data.query?.search ?? []).slice(0, limit).map((item) => {
    const title = item.title ?? "";
    return {
      title,
      url: `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`,
      description: stripTags(item.snippet ?? ""),
    };
  });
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
