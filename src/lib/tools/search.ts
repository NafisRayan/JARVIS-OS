import { safeFetchText } from "@/lib/safe-fetch";

export type SearchResult = {
  title: string;
  url: string;
  description: string;
};

const FETCH_TIMEOUT_MS = 10_000;
// An engine that blocks us is left alone for a while: repeated tries only
// extend the block.
const BLOCK_COOLDOWN_MS = 10 * 60 * 1_000;
const blockedUntil = new Map<string, number>();

// Results are cached per normalized query for 10 minutes, evicted in
// insertion order past 100 entries. Only relevant, non-empty result sets are
// cached. fetchPageText is deliberately never cached: page content must stay
// fresh.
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

/** Test seam: reset the module-level search state between tests. */
export function __clearSearchCache(): void {
  searchCache.clear();
  blockedUntil.clear();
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
    console.warn(`[search] ${keyed.provider} failed, falling back to the free engines:`, err instanceof Error ? err.message : err);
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

  // Engines index keywords, but the model often phrases queries as questions.
  const keywords = normalizeQuery(trimmed);
  const failures: string[] = [];
  for (const engine of ENGINES) {
    if ((blockedUntil.get(engine.name) ?? 0) > Date.now()) {
      failures.push(`${engine.name} blocked us recently`);
      continue;
    }
    try {
      const found = await engine.search(keywords);
      const results = dedupe(engine.filter ? found.filter((r) => isRelevant(r, keywords)) : found).slice(0, limit);
      if (results.length) {
        cacheSet(cacheKey, results);
        return results;
      }
      // Hits that have nothing to do with the query are a soft block, not
      // proof that the web has no answer.
      if (found.length) failures.push(`${engine.name} returned unrelated results`);
    } catch (err) {
      if (err instanceof EngineBlockedError) blockedUntil.set(engine.name, Date.now() + BLOCK_COOLDOWN_MS);
      failures.push(err instanceof Error ? err.message : `${engine.name} failed`);
    }
  }

  // Only a clean "nothing found" from every engine means there are no results.
  if (!failures.length) return [];
  throw new Error(
    `Web search is unavailable right now (${failures.join("; ")}). This does not mean that nothing exists: tell the user the search was blocked, and that a Brave or Tavily API key in Settings makes it reliable.`,
  );
}

const HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.9",
};

/** The engine refuses automated queries for now; asking again makes it worse. */
class EngineBlockedError extends Error {}

const BLOCK_STATUS = new Set([202, 403, 429, 503]);
const CHALLENGE_RE = /complete the following challenge|anomaly-modal|captcha|automated quer/i;

type Engine = {
  name: string;
  /** Drop hits that do not match the query. */
  filter: boolean;
  search: (query: string) => Promise<SearchResult[]>;
};

async function fetchEngine(name: string, url: string, headers: Record<string, string>): Promise<string> {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (BLOCK_STATUS.has(res.status)) throw new EngineBlockedError(`${name} blocked the search (${res.status})`);
  if (!res.ok) throw new Error(`${name} answered ${res.status}`);
  return res.text();
}

/** An engine whose HTML results page is fetched and parsed. */
function pageEngine(name: string, filter: boolean, url: string, parse: (html: string) => SearchResult[]): Engine {
  return {
    name,
    filter,
    search: async (query) => {
      const html = await fetchEngine(name, url + encodeURIComponent(query).replace(/%20/g, "+"), HEADERS);
      const results = parse(html);
      if (!results.length && CHALLENGE_RE.test(html)) throw new EngineBlockedError(`${name} asked for a bot check`);
      return results;
    },
  };
}

/** Tried in order until one gives results. DuckDuckGo first; Marginalia is a
 * small independent index with an API that is open to programs. */
const ENGINES: Engine[] = [
  pageEngine("DuckDuckGo", false, "https://html.duckduckgo.com/html/?q=", parseDuckDuckGo),
  pageEngine("Bing", true, "https://www.bing.com/search?q=", parseBing),
  {
    name: "Marginalia",
    filter: true,
    search: async (query) => {
      const url = `https://api2.marginalia-search.com/search?count=20&query=${encodeURIComponent(query)}`;
      const data = JSON.parse(await fetchEngine("Marginalia", url, { "API-Key": "public" })) as {
        results?: Array<{ title?: string; url?: string; description?: string }>;
      };
      return (data.results ?? []).flatMap((r) => toResult(r.title ?? "", r.url ?? "", r.description ?? ""));
    },
  },
];

/** One result, or none when the link is not a web page or points back at the engine (ads, tracking). */
function toResult(title: string, url: string, description: string): SearchResult[] {
  const clean = stripTags(title);
  if (!clean || !/^https?:\/\//i.test(url) || !URL.canParse(url)) return [];
  if (/(?:^|\.)(?:duckduckgo|bing)\.com$/i.test(new URL(url).hostname)) return [];
  return [{ title: clean, url, description: stripTags(description) }];
}

/** `result__a` links go through a redirect that carries the target in `uddg`. */
function parseDuckDuckGo(html: string): SearchResult[] {
  return html.split(/(?=<a[^>]*class="result__a")/).slice(1).flatMap((block) => {
    const link = /^<a([^>]*)>([\s\S]*?)<\/a>/.exec(block);
    const href = attribute(link?.[1] ?? "", "href").replace(/^\/\//, "https://");
    if (!link || !URL.canParse(href)) return [];
    const snippet = /class="result__snippet"[^>]*>([\s\S]*?)<\/a>/.exec(block)?.[1] ?? "";
    return toResult(link[2], new URL(href).searchParams.get("uddg") ?? href, snippet);
  });
}

/** `b_algo` items link through a redirect whose `u` is "a1" + the base64url target. */
function parseBing(html: string): SearchResult[] {
  return html.split('<li class="b_algo"').slice(1).flatMap((block) => {
    const link = /<h2[^>]*>\s*<a([^>]*)>([\s\S]*?)<\/a>/.exec(block);
    const href = attribute(link?.[1] ?? "", "href");
    if (!link || !URL.canParse(href)) return [];
    const target = new URL(href).searchParams.get("u");
    const url = target?.startsWith("a1") ? Buffer.from(target.slice(2), "base64url").toString("utf8") : href;
    return toResult(link[2], url, /<p[^>]*>([\s\S]*?)<\/p>/.exec(block)?.[1] ?? "");
  });
}

function attribute(tag: string, name: string): string {
  return (new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1] ?? "").replace(/&amp;/g, "&");
}

function dedupe(results: SearchResult[]): SearchResult[] {
  const seen = new Set<string>();
  return results.filter((r) => !seen.has(r.url) && seen.add(r.url));
}

const STOP_WORDS = new Set("a an the of in on at to for from by with and or is are was were be do does did how what who when where why which".split(" "));
const wordsOf = (text: string) => text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];

/** Engines answer scripts they distrust with unrelated pages. A real hit
 * mentions more than half of the query's words (both words of a name), or all
 * of them run together ("adalovelace"). */
function isRelevant(result: SearchResult, query: string): boolean {
  // These scripts have no spaces between words, so there is nothing to count.
  if (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u.test(query)) return true;
  const all = [...new Set(wordsOf(query))];
  const meaningful = all.filter((w) => !STOP_WORDS.has(w));
  const wanted = meaningful.length ? meaningful : all;
  if (!wanted.length) return true;
  const text = `${result.title} ${result.description} ${result.url}`.toLowerCase();
  const words = new Set(wordsOf(text));
  // Long words also match inside others ("rayan" in "nafisrayan"); short ones would match by accident.
  const hits = wanted.filter((w) => words.has(w) || (w.length > 3 && text.includes(w))).length;
  return hits > wanted.length / 2 || (wanted.length > 1 && text.includes(wanted.join("")));
}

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

export function stripTags(html: string): string {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d{1,6});/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([\da-f]{1,5});/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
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
