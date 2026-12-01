import { search, SafeSearchType } from "duck-duck-scrape";
import { safeFetchText } from "@/lib/safe-fetch";

export type SearchResult = {
  title: string;
  url: string;
  description: string;
};

const RETRY_DELAYS_MS = [1_500, 4_000];

function delay(ms: number): Promise<void> {
  const { promise, resolve } = Promise.withResolvers<void>();
  setTimeout(resolve, ms);
  return promise;
}

export async function webSearch(query: string, limit = 8): Promise<SearchResult[]> {
  const trimmed = query.trim();
  if (!trimmed) throw new Error("web_search requires a non-empty query");

  // The scraping client is frequently rate-limited ("anomaly" responses), so retry
  // with backoff before giving up.
  let lastError: unknown;
  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
    if (attempt > 0) await delay(RETRY_DELAYS_MS[attempt - 1]);
    try {
      const res = await search(trimmed, { safeSearch: SafeSearchType.OFF });
      // An anomaly block frequently parses as an empty result set rather than a
      // thrown error — an empty scrape must not short-circuit: fall through to
      // the direct HTML endpoints, which sit in separate rate-limit pools.
      if (res.noResults || !res.results?.length) break;
      return res.results.slice(0, limit).map((r) => ({
        title: r.title,
        url: r.url,
        description: stripTags(r.description ?? ""),
      }));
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
    if (results.length) return results;
    sawEmptyPage = true;
  } catch (err) {
    lastError = err;
  }
  try {
    const results = await liteSearch(trimmed, limit);
    if (results.length) return results;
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

async function htmlSearch(query: string, limit: number): Promise<SearchResult[]> {
  const res = await fetch(
    `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`,
    {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
      },
      signal: AbortSignal.timeout(15_000),
    },
  );
  if (!res.ok) throw new Error(`html endpoint returned ${res.status}`);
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
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`lite endpoint returned ${res.status}`);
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
