import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { webSearch, fetchPageText, parseMarkdownResults, __clearSearchCache } from "@/lib/tools/search";

const fetchMock = vi.fn();
const safeFetchTextMock = vi.fn();

vi.mock("@/lib/safe-fetch", () => ({
  safeFetchText: (...args: unknown[]) => safeFetchTextMock(...args),
}));

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  __clearSearchCache();
});

afterEach(() => {
  fetchMock.mockReset();
  safeFetchTextMock.mockReset();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function page(body: string, status = 200, type = "text/plain") {
  return new Response(body, { status, headers: { "content-type": type } });
}

function braveEndpoint(results: unknown[] = [{ title: "T", url: "https://x.test", description: "D" }]) {
  return page(JSON.stringify({ web: { results } }), 200, "application/json");
}

/** Bing RSS feed — the chain's first source; items short-circuit the rest. */
function rssItems(items: Array<{ title: string; url: string; description?: string }>): string {
  return `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel>${items
    .map((i) => `<item><title>${i.title}</title><link>${i.url}</link><description>${i.description ?? ""}</description></item>`)
    .join("")}</channel></rss>`;
}
function bingEndpoint(items: Array<{ title: string; url: string; description?: string }> = []) {
  return page(rssItems(items), 200, "application/rss+xml");
}
const BING_ITEMS = [{ title: "Nafis Rayan", url: "https://github.com/NafisRayan", description: "Engineer." }];

/** A rendered search results page (DDG-style): uddg-wrapped result headings
 * with favicon chrome and prose snippet links. */
function renderedUddgPage() {
  const uddg = (url: string) =>
    `https://duckduckgo.com/l/?uddg=${encodeURIComponent(url)}&rut=abc123`;
  return [
    "Title: Sazzad Quadir at DuckDuckGo",
    "URL Source: https://html.duckduckgo.com/html?q=test",
    "",
    "Markdown Content:",
    "[](https://html.duckduckgo.com/html?q=test)",
    "",
    `## [Poet Sazzad Quadir passes away - Daily Sun](${uddg("https://www.daily-sun.com/post/217617")})`,
    "",
    `[![Image 1](https://external-content.duckduckgo.com/ip3/x.ico)](${uddg("https://www.daily-sun.com/post/217617")})[www.daily-sun.com/post/217617](${uddg("https://www.daily-sun.com/post/217617")})`,
    "",
    `[Noted poet and journalist **Sazzad** Qadir died of old age complications. Government leaders expressed deep shock at his death.](${uddg("https://www.daily-sun.com/post/217617")})`,
    "",
    `## [Poet Sazzad Quadir no more | The Daily Star](${uddg("https://www.thedailystar.net/country/news/1387375")})`,
    "",
    `[www.thedailystar.net/country/news/1387375](${uddg("https://www.thedailystar.net/country/news/1387375")})`,
    "",
    `[Noted poet and journalist **Sazzad** Qadir dies of old age complications at a Dhaka hospital. He was 70.](${uddg("https://www.thedailystar.net/country/news/1387375")})`,
  ].join("\n");
}

/** A rendered page from a direct-linking engine (Mojeek/Brave-style): result
 * headings carry the target URL directly, no uddg wrapper. */
function renderedDirectPage() {
  return [
    "Title: H.M. Sazzad Quadir - Search",
    "",
    "Markdown Content:",
    "",
    "## [H.M. Sazzad Quadir - | Another Software Engineer LinkedIn](https://bd.linkedin.com/in/sazzadquadir)",
    "",
    "[Software engineer and tech lead. Building systems that scale.](https://bd.linkedin.com/in/sazzadquadir)",
    "",
    "## [Sazzad Quadir Books - Rokomari](https://www.rokomari.com/book/author/4892)",
    "",
    "[Author page listing published books and editions.](https://www.rokomari.com/book/author/4892)",
  ].join("\n");
}

/** A rendered challenge page: real browser HTML, zero result headings. */
function renderedChallengePage() {
  return "Title: bot challenge\nURL Source: https://html.duckduckgo.com/html\n\nMarkdown Content:\n[anomaly detected — verifying your browser](https://duckduckgo.com/block)";
}

describe("keyed API path", () => {
  it("uses the configured API and never touches the URL system", async () => {
    fetchMock.mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith("https://api.search.brave.com/")) return Promise.resolve(braveEndpoint());
      throw new Error(`unexpected fetch: ${url}`);
    });

    const results = await webSearch("anything", 8, { provider: "brave", apiKey: "k" });

    expect(results).toEqual([{ title: "T", url: "https://x.test", description: "D" }]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain("api.search.brave.com");
  });

  it("falls back to the URL system when the API fails or yields nothing", async () => {
    fetchMock.mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith("https://api.search.brave.com/")) return Promise.resolve(page("nope", 500));
      if (url.startsWith("https://www.bing.com/search")) return Promise.resolve(bingEndpoint());
      if (url.startsWith("https://r.jina.ai/")) return Promise.resolve(page(renderedUddgPage()));
      throw new Error(`unexpected fetch: ${url}`);
    });

    const results = await webSearch("sazzad quadir", 8, { provider: "brave", apiKey: "k" });

    expect(results).toHaveLength(2);
    expect(results[0].url).toBe("https://www.daily-sun.com/post/217617");
    expect(String(fetchMock.mock.calls[1][0])).toContain("bing.com");
    expect(String(fetchMock.mock.calls[2][0])).toContain("r.jina.ai");
  });
});

describe("URL-based search system", () => {
  it("throws instead of returning silent no-results when the chain budget is exhausted", async () => {
    // Every source would return an empty 200 (the DDG-challenge shape), but
    // the clock jumps past the chain deadline the moment the first source
    // actually runs — anchored to the fetch event, not to Date.now call
    // counts, so internal clock-read refactors cannot break the test.
    const emptyPage = page("Title: x\n\nMarkdown Content:\n[](https://html.duckduckgo.com/html?q=q)");
    const realNow = Date.now();
    let fetchStarted = false;
    fetchMock.mockImplementation(async () => {
      fetchStarted = true;
      return emptyPage;
    });
    const nowSpy = vi.spyOn(Date, "now").mockImplementation(() => (fetchStarted ? realNow + 50_000 : realNow));
    try {
      await expect(webSearch("budget exhaustion probe", 5)).rejects.toThrow(/chain budget ran out/);
    } finally {
      nowSpy.mockRestore();
    }
  });
  it("scrapes the DDG html results page through the renderer, parsing uddg targets", async () => {
    // Bing returns an empty feed so the renderer chain actually runs.
    fetchMock.mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith("https://www.bing.com/search")) return Promise.resolve(bingEndpoint());
      if (url.startsWith("https://r.jina.ai/")) return Promise.resolve(page(renderedUddgPage()));
      throw new Error(`unexpected fetch: ${url}`);
    });

    const results = await webSearch("sazzad quadir");

    const urls = (fetchMock.mock.calls as unknown as [string, { signal?: unknown }][]).map(([u, init]) => [u, init] as const);
    const jinaCall = urls.find(([u]) => u.includes("r.jina.ai"));
    expect(jinaCall?.[0]).toBe("https://r.jina.ai/https://html.duckduckgo.com/html/?q=sazzad+quadir");
    expect(urls.filter(([u]) => u.includes("r.jina.ai"))).toHaveLength(1);
    expect(jinaCall?.[1].signal).toBeInstanceOf(AbortSignal);
    expect(results).toHaveLength(2);
    expect(results[0]).toEqual({
      title: "Poet Sazzad Quadir passes away - Daily Sun",
      url: "https://www.daily-sun.com/post/217617",
      description:
        "Noted poet and journalist Sazzad Qadir died of old age complications. Government leaders expressed deep shock at his death.",
    });
    expect(results[1].url).toBe("https://www.thedailystar.net/country/news/1387375");
  });

  it("moves to the next source when a page renders empty, any engine works", async () => {
    // Bing empty, then a challenge page, an empty render, and finally a
    // direct-linking engine — the chain must walk all of them.
    fetchMock.mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith("https://www.bing.com/search")) return Promise.resolve(bingEndpoint());
      if (url.includes("html.duckduckgo.com")) return Promise.resolve(page(renderedChallengePage()));
      if (url.includes("lite.duckduckgo.com")) return Promise.resolve(page("nothing here"));
      if (url.includes("mojeek.com")) return Promise.resolve(page(renderedDirectPage()));
      return Promise.resolve(page("nothing here"));
    });

    const results = await webSearch("sazzad quadir");

    expect(results).toHaveLength(2);
    expect(results[0]).toEqual({
      title: "H.M. Sazzad Quadir - | Another Software Engineer LinkedIn",
      url: "https://bd.linkedin.com/in/sazzadquadir",
      description: "Software engineer and tech lead. Building systems that scale.",
    });
    const urls = (fetchMock.mock.calls as unknown as [string][]).map(([u]) => u);
    expect(urls.some((u) => u.includes("html.duckduckgo.com"))).toBe(true);
    expect(urls.some((u) => u.includes("lite.duckduckgo.com"))).toBe(true);
    expect(urls.some((u) => u.includes("mojeek.com"))).toBe(true);
  });

  it("retries every source with the raw phrasing when the keywords yield nothing", async () => {
    fetchMock.mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("q=who+is+x+test")) return Promise.resolve(page(renderedDirectPage()));
      return Promise.resolve(page(renderedChallengePage()));
    });

    const results = await webSearch("who is x test");

    expect(results).toHaveLength(2);
    const rendered = (fetchMock.mock.calls as unknown as [string][])
      .map(([u]) => u)
      .filter((u) => u.includes("q=who+is+x+test"));
    expect(rendered.length).toBeGreaterThan(0);
  });

  it("normalizes question scaffolding before building source URLs", async () => {
    fetchMock.mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith("https://www.bing.com/search")) return Promise.resolve(bingEndpoint());
      if (url.startsWith("https://r.jina.ai/")) return Promise.resolve(page(renderedUddgPage()));
      throw new Error(`unexpected fetch: ${url}`);
    });

    await webSearch("who is sazzad quadir?");

    // The renderer URL carries the normalized variant (+ separators); the
    // query text reaches neither source with its "who is" scaffolding.
    const jinaUrl = String(fetchMock.mock.calls.map(([u]) => u).find((u) => u.includes("r.jina.ai")));
    expect(jinaUrl).toContain("q=sazzad+quadir");
    expect(jinaUrl).not.toContain("who+is");
  });

  it("throws a rate-limit error when every source fails", async () => {
    fetchMock.mockResolvedValue(page("slow down", 429));

    await expect(webSearch("anything")).rejects.toThrow(/temporarily unavailable/);
  });

  it("abandons a hung render after the timeout and reports unavailability", async () => {
    vi.useFakeTimers();
    // Bing answers instantly (empty feed); only the renderer hangs, and the
    // race bound in scrapeHtmlResults must cut it off.
    fetchMock.mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith("https://www.bing.com/search")) return Promise.resolve(bingEndpoint());
      return new Promise(() => {});
    });

    const pending = webSearch("hung render").catch((err: unknown) => err);
    const advance = (async () => {
      for (let i = 0; i < 400; i++) await vi.advanceTimersByTimeAsync(1_000);
    })();
    const err = await pending;
    await advance;

    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toMatch(/temporarily unavailable/);
  });
});

describe("parseMarkdownResults", () => {
  it("parses uddg-wrapped and direct-link results from the same page", () => {
    const md = [
      `## [Wrapped result](https://duckduckgo.com/l/?uddg=${encodeURIComponent("https://wrapped.test/a")}&rut=abc)`,
      "",
      `[Prose snippet for the wrapped result with words](https://duckduckgo.com/l/?uddg=${encodeURIComponent("https://wrapped.test/a")}&rut=abc)`,
      "",
      "## [Direct result](https://direct.test/b)",
      "",
      "[Snippet for the direct result also with words](https://direct.test/b)",
    ].join("\n");
    const results = parseMarkdownResults(md, 10);
    expect(results).toEqual([
      { title: "Wrapped result", url: "https://wrapped.test/a", description: "Prose snippet for the wrapped result with words" },
      { title: "Direct result", url: "https://direct.test/b", description: "Snippet for the direct result also with words" },
    ]);
  });

  it("drops portal homepages, duplicates and respects the limit", () => {
    const md = [
      "## [Google](https://www.google.com/)",
      "",
      "## [Dup](https://same.test/1)",
      "",
      "## [Dup again](https://same.test/1)",
      "",
      "## [Keep](https://keep.test/2)",
    ].join("\n");
    const results = parseMarkdownResults(md, 10);
    // Portal homepage dropped; the duplicate URL keeps only its first entry.
    expect(results).toEqual([
      { title: "Dup", url: "https://same.test/1", description: "" },
      { title: "Keep", url: "https://keep.test/2", description: "" },
    ]);

    const many = Array.from({ length: 5 }, (_, i) => `## [R${i}](https://r${i}.test/x)`).join("\n\n");
    expect(parseMarkdownResults(many, 3)).toHaveLength(3);
  });

  it("returns zero results for a rendered challenge page", () => {
    expect(parseMarkdownResults(renderedChallengePage(), 10)).toEqual([]);
  });
});

describe("webSearch result cache", () => {
  it("serves an identical query from cache within the TTL without re-hitting sources", async () => {
    fetchMock.mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith("https://www.bing.com/search")) return Promise.resolve(bingEndpoint(BING_ITEMS));
      throw new Error(`unexpected fetch: ${url}`);
    });

    const first = await webSearch("cache hit query");
    const second = await webSearch("cache hit query");

    expect(second).toEqual(first);
    // One render for the first search; the cached second adds none.
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("refetches once the 10-minute cache TTL expires", async () => {
    vi.useFakeTimers();
    // Fresh Response per call: a resolved value would be a single consumed
    // body whose reuse throws and queues fake-timer backoffs that never run.
    fetchMock.mockImplementation(() => Promise.resolve(bingEndpoint(BING_ITEMS)));

    await webSearch("ttl query");

    await vi.advanceTimersByTimeAsync(10 * 60 * 1_000 - 1);
    fetchMock.mockClear();
    await webSearch("ttl query");
    expect(fetchMock).toHaveBeenCalledTimes(0);

    await vi.advanceTimersByTimeAsync(1);
    await webSearch("ttl query");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("fetchPageText", () => {
  it("returns page text for a normal URL", async () => {
    safeFetchTextMock.mockResolvedValue({
      res: new Response(null, { status: 200, headers: { "content-type": "text/html" } }),
      text: "<html><body><p>Hello world</p></body></html>",
    });

    const text = await fetchPageText("https://example.test/page");
    expect(text).toContain("Hello world");
    expect(safeFetchTextMock).toHaveBeenCalledWith(
      "https://example.test/page",
      expect.objectContaining({ timeoutMs: expect.any(Number) }),
    );
  });

  it("propagates failures from the safe fetcher", async () => {
    safeFetchTextMock.mockRejectedValue(new Error("blocked"));
    await expect(fetchPageText("https://example.test/page")).rejects.toThrow("blocked");
  });
});
