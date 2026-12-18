import { safeFetchText } from "@/lib/safe-fetch";

export type SearchResult = {
  title: string;
  url: string;
  description: string;
};

const FETCH_TIMEOUT_MS = 10_000;
// r.jina.ai renders the page with a headless browser before responding —
// count on several seconds even when DDG is quick.
const JINA_TIMEOUT_MS = 25_000;
// Total wall-clock budget for the whole source×variant chain (all keyless
// searches run inside /api/chat's 60s maxDuration, alongside the model call's
// other work). Once spent, remaining sources are skipped instead of stacking
// 25s render timeouts into a multi-minute turn.
const CHAIN_BUDGET_MS = 40_000;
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

/** Rejects unless `p` settles within `ms` — a race bound independent of the
 * fetch signal, so a hung response body can't outlive the budget. */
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

  // URL-based search chain — platform agnostic. Search engines hard-wall
  // direct server-side fetches (DDG answers every endpoint with an HTTP 202
  // anomaly challenge), so each source's results page is loaded through
  // r.jina.ai's keyless reader, which renders it with a headless browser.
  // Any engine's HTML results URL works; the parser only needs prominent
  // markdown links. Sources run per query variant (keywords first, raw
  // phrasing second).
  let sawEmptyPage = false;
  const chainDeadline = Date.now() + CHAIN_BUDGET_MS;
  variantLoop: for (const variant of variants) {
    const encoded = encodeURIComponent(variant).replace(/%20/g, "+");
    // Bing RSS runs ahead of the renderer chain: keyless, served by a second
    // independent provider, and immune to the anti-bot challenges that each
    // engine serves to r.jina.ai's browser. When it answers, the whole
    // renderer hop (and its ~20 RPM anonymous ceiling) is skipped.
    try {
      const results = await bingRssSearch(variant, limit);
      if (results.length) {
        cacheSet(cacheKey, results);
        return results;
      }
    } catch (err) {
      lastError = err;
      await backoffAfterFailure(err);
    }
    for (const source of HTML_SEARCH_SOURCES) {
      if (Date.now() >= chainDeadline) {
        lastError = new Error(`search chain budget (${CHAIN_BUDGET_MS}ms) exhausted`);
        break variantLoop;
      }
      try {
        const results = await scrapeHtmlResults(source(encoded), limit, chainDeadline);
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

  // Budget exhaustion must surface as a provider failure, not as silent "no
  // results": an early empty-200 (exactly what a DDG challenge page gives)
  // would otherwise mask every source that never got its turn.
  if (Date.now() >= chainDeadline) {
    throw new Error(
      `Web search is temporarily unavailable (the chain budget ran out): ${
        lastError instanceof Error ? lastError.message : "no provider responded in time"
      }`,
    );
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

/** Platform-agnostic HTML search sources. Any engine whose results page lists
 * hits as prominent links works through the renderer; add a template here to
 * wire in another engine. DDG html runs first (the app's default engine). */
const HTML_SEARCH_SOURCES: Array<(encodedQuery: string) => string> = [
  (q) => `https://html.duckduckgo.com/html/?q=${q}`,
  (q) => `https://lite.duckduckgo.com/lite/?q=${q}`,
  (q) => `https://www.mojeek.com/search?q=${q}`,
  (q) => `https://search.brave.com/search?q=${q}`,
];

const ENGINE_HOST_RE =
  /^(?:(?:www|html|lite|search)\.)?(?:duckduckgo|google|bing|brave|mojeek|ecosia|startpage|yandex)\.[a-z.]{2,}$/i;

/** Bing's RSS mirror of web search: stable XML, no bot wall, no API key. */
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

/** Minimal RSS/XML child extraction, CDATA-tolerant. */
function xmlTag(block: string, tag: string): string {
  const m = new RegExp(`<${tag}>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?<\\/${tag}>`).exec(block);
  return (m?.[1] ?? "").trim();
}

/** A rendered page with these markers is an anti-bot challenge, not an empty
 * results page — DDG now serves its "select all squares containing a duck"
 * wall to r.jina.ai's browser too, with HTTP 200. Parsing it as zero results
 * would mask the failure as a silent "no hits"; throwing sends the chain to
 * the next source. Two corroborating markers keep a page that merely *talks
 * about* challenges (e.g. anomaly-detection results) parsing normally. */
const CHALLENGE_PAGE_RE =
  /(?:challenge|captcha|anomaly)[\s\S]{0,400}(?:verify|human|complete the following|not a bot|select all)/i;

/** Scrapes one search-results HTML page through the rendering proxy. The
 * whole request+read is raced against a timer: the request signal aborts the
 * connection, but a hung response body would otherwise evade it. The race
 * bound is the smaller of the render timeout and the chain's remaining
 * budget, so a source started just before the deadline can't run past it. */
async function scrapeHtmlResults(sourceUrl: string, limit: number, deadlineMs: number): Promise<SearchResult[]> {
  const remaining = deadlineMs - Date.now();
  const bound = Math.min(JINA_TIMEOUT_MS, Math.max(remaining, 1));
  const text = await withTimeout(
    (async () => {
      const res = await fetch(`https://r.jina.ai/${sourceUrl}`, {
        headers: DDG_HEADERS,
        signal: AbortSignal.timeout(bound),
      });
      if (!res.ok) throw new EndpointStatusError("html-scrape", res.status);
      return res.text();
    })(),
    bound,
    "html-scrape",
  );
  const results = parseMarkdownResults(text, limit);
  if (!results.length && CHALLENGE_PAGE_RE.test(text)) {
    throw new Error(`search results page was an anti-bot challenge: ${sourceUrl}`);
  }
  return results;
}

/** Parses a rendered search results page (markdown from the reader). Each
 * result is a `## [title](url)` heading — direct links on most engines,
 * uddg-wrapped targets on DDG — followed by a snippet link. A rendered
 * challenge page has no such headings, so it parses as zero results and the
 * next source runs. */
export function parseMarkdownResults(md: string, limit: number): SearchResult[] {
  const results: SearchResult[] = [];
  const seen = new Set<string>();
  const headingRe = /^##\s+\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)\s*$/gm;
  let m: RegExpExecArray | null;
  while ((m = headingRe.exec(md)) && results.length < limit) {
    const title = stripTags(m[1]);
    let url = m[2];
    const uddg = /[?&]uddg=([^)&]+)/.exec(url);
    if (uddg) {
      try {
        url = decodeURIComponent(uddg[1]);
      } catch {
        continue;
      }
    }
    try {
      const parsed = new URL(url);
      // Portal homepages and nav chrome are not web results; dropping them
      // keeps an all-noise page reading as empty so the next source runs.
      if (!/^https?:$/.test(parsed.protocol)) continue;
      if (ENGINE_HOST_RE.test(parsed.host) && parsed.pathname === "/") continue;
    } catch {
      continue;
    }
    if (!title || seen.has(url)) continue;
    seen.add(url);
    // Snippet: within this heading's block, the link whose text reads like
    // prose (favicon wrappers and visible-URL lines are short and spaceless).
    const headingEnd = m.index + m[0].length;
    const nextHeading = md.slice(headingEnd).search(/^##\s+\[/m);
    const block = md.slice(headingEnd, nextHeading === -1 ? undefined : headingEnd + nextHeading);
    const snippetRe = /\[([^\]]+)\]\(https?:\/\/[^)]+\)/g;
    let best = "";
    let s: RegExpExecArray | null;
    while ((s = snippetRe.exec(block))) {
      const text = s[1];
      if (text.includes(" ") && text.length > best.length) best = text;
    }
    results.push({
      title,
      url,
      description: stripTags(best.replace(/\*\*/g, "")),
    });
  }
  return results;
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
