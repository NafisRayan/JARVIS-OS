import { XMLParser } from "fast-xml-parser";
import { safeFetchText } from "@/lib/safe-fetch";

export type NewsItem = {
  title: string;
  link: string;
  summary: string;
  source: string;
  date: string;
};

export function parseFeed(xml: string, fallbackSource: string): NewsItem[] {
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: "@_",
  });
  const doc = parser.parse(xml) as Record<string, unknown>;
  const channel = (doc.rss as { channel?: { item?: unknown } } | undefined)?.channel;
  const feed = doc.feed as { entry?: unknown } | undefined;
  const rdf = doc["rdf:RDF"] as { item?: unknown } | undefined;
  const rawItems = channel?.item ?? feed?.entry ?? rdf?.item;
  if (rawItems == null) return [];
  const items = (Array.isArray(rawItems) ? rawItems : [rawItems]) as Array<
    Record<string, unknown>
  >;

  const text = (v: unknown): string => {
    if (v == null) return "";
    if (typeof v === "string") return v;
    if (typeof v === "object") {
      const obj = v as Record<string, unknown>;
      if (typeof obj["#text"] === "string") return obj["#text"];
      if (typeof obj["@_href"] === "string") return obj["@_href"];
    }
    return String(v);
  };

  return items.slice(0, 20).map((item) => {
    let link = text(item.link);
    if (!link && Array.isArray(item.link)) link = text(item.link[0]);
    const summary = text(item.description ?? item.summary ?? item.content)
      .replace(/<[^>]*>/g, "")
      .trim()
      .slice(0, 300);
    return {
      title: text(item.title).trim(),
      link,
      summary,
      source: text(item.source) || fallbackSource,
      date: text(item.pubDate ?? item.updated ?? item["dc:date"]),
    };
  });
}

export async function fetchFeeds(urls: string[], limit = 12): Promise<NewsItem[]> {
  const results = await Promise.allSettled(
    urls.map(async (url) => {
      // SSRF guard: feed URLs are user-configured (Settings) — a private or
      // cloud-metadata target is rejected; failures are skipped per-feed.
      const { res, text } = await safeFetchText(url, {
        headers: { "User-Agent": "Mozilla/5.0 (JARVIS assistant)" },
        timeoutMs: 10_000,
        maxBytes: 5_000_000,
      });
      if (!res.ok) throw new Error(`feed ${url}: ${res.status}`);
      return parseFeed(text, new URL(url).hostname);
    }),
  );
  const items = results.flatMap((r) => (r.status === "fulfilled" ? r.value : []));
  return items.slice(0, limit);
}
