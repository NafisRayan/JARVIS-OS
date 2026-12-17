import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { webSearch, fetchPageText, __clearSearchCache } from "@/lib/tools/search";

const searchMock = vi.fn();
const fetchMock = vi.fn();
const safeFetchTextMock = vi.fn();

vi.mock("duck-duck-scrape", () => ({
  SafeSearchType: { OFF: -1 },
  search: (...args: unknown[]) => searchMock(...args),
}));

vi.mock("@/lib/safe-fetch", () => ({
  safeFetchText: (...args: unknown[]) => safeFetchTextMock(...args),
}));

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  __clearSearchCache();
});

afterEach(() => {
  fetchMock.mockReset();
  searchMock.mockReset();
  safeFetchTextMock.mockReset();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function htmlEndpoint(body: string, status = 200) {
  return new Response(body, { status, headers: { "content-type": "text/html" } });
}

function liteResultsPage() {
  const uddg = (url: string) =>
    `//duckduckgo.com/l/?uddg=${encodeURIComponent(url)}&amp;rut=abc`;

  return `
  <table>
    <tr><td><a rel="nofollow" href="${uddg("https://github.com/NafisRayan")}">NafisRayan · GitHub</a></td></tr>
    <tr><td class="result-snippet">A part-time software engineer.</td></tr>
    <tr><td><a rel="nofollow" href="${uddg("https://bd.linkedin.com/in/nafisrayan")}">Nafis Rayan - LinkedIn</a></td></tr>
    <tr><td class="result-snippet">Full-Stack Developer at Brain Station 23.</td></tr>
    <tr><td><a href="/_pagination">Next page</a></td></tr>
  </table>`;
}

function scraperResult(url = "https://x.test") {
  return { noResults: false, results: [{ title: "T", url, description: "<b>D</b>" }] };
}

const expectedScrape = [{ title: "T", url: "https://x.test", description: "D" }];

function htmlResultsPage() {
  const uddg = (url: string) => `//duckduckgo.com/l/?uddg=${encodeURIComponent(url)}&amp;rut=abc`;
  return `
    <div class="result">
      <a rel="nofollow" class="result__a" href="${uddg("https://x.test")}">T</a>
      <a class="result__snippet">D</a>
    </div>`;
}

function rssEndpoint(
  items = `<item><title>T</title><link>https://x.test</link><description>D</description></item>`,
) {
  return htmlEndpoint(
    `<?xml version="1.0" encoding="utf-8"?><rss version="2.0"><channel>${items}</channel></rss>`,
  );
}

describe("webSearch fallbacks", () => {
  it("returns Bing RSS results without hitting fallback engines", async () => {
    fetchMock.mockResolvedValueOnce(rssEndpoint());

    const results = await webSearch("anything");

    expect(results).toEqual(expectedScrape);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain("bing.com/search?q=anything");
    expect(searchMock).not.toHaveBeenCalled();
  });

  it("falls back to the DuckDuckGo HTML endpoint when Bing is blocked", async () => {
    fetchMock
      .mockResolvedValueOnce(htmlEndpoint("<html></html>", 403)) // bing rss
      .mockResolvedValueOnce(htmlEndpoint(htmlResultsPage()));

    const results = await webSearch("nafis rayan");

    expect(results).toEqual(expectedScrape);
    const [bingCall, htmlCall] = fetchMock.mock.calls as unknown as [string, RequestInit][];
    expect(String(bingCall[0])).toContain("bing.com");
    expect(String(htmlCall[0])).toContain("html.duckduckgo.com");
    // Every outbound fetch is timeout-bounded.
    expect(bingCall[1].signal).toBeInstanceOf(AbortSignal);
    expect(htmlCall[1].signal).toBeInstanceOf(AbortSignal);
  });

  it("searches the normalized keywords when the model sends a question", async () => {
    fetchMock.mockResolvedValueOnce(rssEndpoint());

    await webSearch("who is nafis rayan?");

    const url = String(fetchMock.mock.calls[0][0]);
    expect(url).toContain("bing.com/search?q=nafis%20rayan");
    expect(url).not.toContain("who");
  });

  it("falls back to the raw phrasing when the normalized keywords yield nothing", async () => {
    // keywords variant: Bing legitimately returns zero hits; DDG answers every
    // attempt with its 202 challenge page (a block, so no backoff delays).
    fetchMock.mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith("https://www.bing.com/")) {
        return Promise.resolve(rssEndpoint(url.includes("q=x%20test") ? "" : undefined));
      }
      return Promise.resolve(htmlEndpoint("<html><body>anomaly</body></html>", 202));
    });

    const results = await webSearch("who is x test");

    expect(results).toEqual(expectedScrape);
    const bingUrls = (fetchMock.mock.calls as unknown as [string][])
      .map(([u]) => u)
      .filter((u) => u.includes("bing.com"));
    expect(bingUrls).toHaveLength(2);
    expect(bingUrls[0]).toContain("q=x%20test");
    expect(bingUrls[1]).toContain("q=who%20is%20x%20test");
  });

  it("drops search-portal homepages that leak into the results feed", async () => {
    fetchMock.mockResolvedValueOnce(
      rssEndpoint(
        `<item><title>Google</title><link>https://www.google.com/</link><description>Search the world's information.</description></item>` +
          `<item><title>Real</title><link>https://real.test/page</link><description>Content</description></item>`,
      ),
    );

    const results = await webSearch("anything");

    expect(results).toEqual([{ title: "Real", url: "https://real.test/page", description: "Content" }]);
  });

  it("treats a DuckDuckGo challenge page as a block and recovers via the lite endpoint", async () => {
    // bing rss: blocked outright. html endpoint: DDG's anti-bot challenge — an
    // HTTP 202 whose body parses as zero results unless classified as a block.
    fetchMock
      .mockResolvedValueOnce(htmlEndpoint("<html></html>", 403))
      .mockResolvedValueOnce(htmlEndpoint("<html><body>anomaly detected</body></html>", 202))
      .mockResolvedValueOnce(htmlEndpoint(liteResultsPage()));

    const results = await webSearch("nafis rayan");

    expect(results).toHaveLength(2);
    expect(results[0]).toEqual({
      title: "NafisRayan · GitHub",
      url: "https://github.com/NafisRayan",
      description: "A part-time software engineer.",
    });
    expect(results[1].url).toBe("https://bd.linkedin.com/in/nafisrayan");
    const [, htmlCall, liteCall] = fetchMock.mock.calls as unknown as [string, RequestInit][];
    expect(String(htmlCall[0])).toContain("html.duckduckgo.com");
    expect(String(liteCall[0])).toContain("lite.duckduckgo.com");
    expect(liteCall[1].signal).toBeInstanceOf(AbortSignal);
  });

  it("throws a rate-limit error when every endpoint fails", async () => {
    searchMock.mockRejectedValue(new Error("anomaly"));
    fetchMock.mockResolvedValue(htmlEndpoint("<html></html>", 429));

    await expect(webSearch("anything")).rejects.toThrow(/temporarily unavailable/);
  });

  it("backs off a bounded jittered delay before retrying a rate-limited scrape", async () => {
    vi.useFakeTimers();
    fetchMock.mockResolvedValue(htmlEndpoint("<html></html>", 429));
    searchMock
      .mockRejectedValueOnce(new Error("anomaly"))
      .mockResolvedValueOnce(scraperResult());

    const startedAt = Date.now();
    const pending = webSearch("backoff query");
    const expectation = expect(pending).resolves.toEqual(expectedScrape);
    // Advance the fake clock in steps and poll a resolution flag, so `elapsed`
    // reflects the actual sleep rather than the full jump we told the clock.
    let settledFlag = false;
    void pending.then(
      () => {
        settledFlag = true;
      },
      () => {
        settledFlag = true;
      },
    );
    let elapsed = 0;
    while (elapsed < 5_000 && !settledFlag) {
      await vi.advanceTimersByTimeAsync(50);
      elapsed = Date.now() - startedAt;
    }
    await expectation;

    expect(searchMock).toHaveBeenCalledTimes(2);
    // Jittered 500-1500ms wait, and never beyond the ~3s total backoff budget.
    expect(elapsed).toBeGreaterThanOrEqual(500);
    expect(elapsed).toBeLessThanOrEqual(3_000);
  });

  it("abandons a hung scraper after the 10s timeout and reports unavailability", async () => {
    vi.useFakeTimers();
    searchMock.mockImplementation(() => new Promise(() => {}));
    fetchMock.mockResolvedValue(htmlEndpoint("<html></html>", 429));

    const pending = webSearch("hung scraper").catch((err: unknown) => err);
    await vi.advanceTimersByTimeAsync(120_000);
    const err = await pending;

    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toMatch(/temporarily unavailable/);
  });
});

describe("webSearch result cache", () => {
  it("serves an identical query from cache within the TTL without re-hitting the search endpoint", async () => {
    fetchMock.mockImplementation(() => Promise.resolve(rssEndpoint()));

    const first = await webSearch("cache hit query");
    const second = await webSearch("cache hit query");

    expect(second).toEqual(first);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(searchMock).not.toHaveBeenCalled();
  });

  it("refetches once the 10-minute cache TTL expires", async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementation(() => Promise.resolve(rssEndpoint()));

    await webSearch("ttl query");

    await vi.advanceTimersByTimeAsync(10 * 60 * 1_000 - 1);
    await webSearch("ttl query");
    expect(fetchMock).toHaveBeenCalledTimes(1); // still inside the TTL

    await vi.advanceTimersByTimeAsync(1_000);
    await webSearch("ttl query");
    expect(fetchMock).toHaveBeenCalledTimes(2); // expired → refetched
  });

  it("evicts the oldest entry when the cache exceeds 100 queries", async () => {
    fetchMock.mockImplementation(() => Promise.resolve(rssEndpoint()));

    for (let i = 0; i <= 100; i++) await webSearch(`evict query ${i}`);
    expect(fetchMock).toHaveBeenCalledTimes(101);

    fetchMock.mockClear();
    await webSearch("evict query 0"); // oldest → evicted
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fetchMock.mockClear();
    await webSearch("evict query 100"); // newest → still cached
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("normalizes case and whitespace so equal queries share one cache entry", async () => {
    fetchMock.mockImplementation(() => Promise.resolve(rssEndpoint()));

    await webSearch("Foo  BAR");
    await webSearch("  foo\tbar  ");

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("fetchPageText", () => {
  it("is never cached and passes a 10s timeout to safeFetchText", async () => {
    const html = "<html><title>P</title><body>hello</body></html>";
    safeFetchTextMock.mockResolvedValue({
      res: new Response(html, { status: 200, headers: { "content-type": "text/html" } }),
      text: html,
    });

    const first = await fetchPageText("https://page.test");
    const second = await fetchPageText("https://page.test");

    expect(second).toBe(first);
    expect(safeFetchTextMock).toHaveBeenCalledTimes(2); // fresh on every call
    expect(safeFetchTextMock).toHaveBeenLastCalledWith(
      "https://page.test",
      expect.objectContaining({ timeoutMs: 10_000 }),
    );
  });
});
