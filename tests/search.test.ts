import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { webSearch, fetchPageText, __clearSearchCache } from "@/lib/tools/search";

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

type Hit = { title: string; url: string; description?: string };
type Answer = () => Response | Promise<Response>;

const page = (body: string, status = 200) => new Response(body, { status, headers: { "content-type": "text/html" } });

/** Result markup as each engine serves it. */
const ddgPage = (hits: Hit[]) =>
  page(
    hits
      .map(
        (h) => `<div class="result results_links web-result"><h2 class="result__title">
          <a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=${encodeURIComponent(h.url)}&amp;rut=abc">${h.title}</a></h2>
          <a class="result__url" href="//duckduckgo.com/l/?uddg=x">shown url</a>
          <a class="result__snippet" href="//duckduckgo.com/l/?uddg=x">${h.description ?? ""}</a></div>`,
      )
      .join(""),
  );
const bingPage = (hits: Hit[]) =>
  page(
    `<ol>${hits
      .map(
        (h) => `<li class="b_algo" data-id><div class="b_tpcn"><a class="tilk" href="https://www.bing.com/ck/a?u=a1x"></a></div>
          <h2><a target="_blank" href="https://www.bing.com/ck/a?!&amp;&amp;p=1&amp;u=a1${Buffer.from(h.url).toString("base64url")}&amp;ntb=1" h="ID=1">${h.title}</a></h2>
          <p class="b_lineclamp2">${h.description ?? ""}</p></li>`,
      )
      .join("")}</ol>`,
  );
const marginalia = (hits: Hit[]) => page(JSON.stringify({ license: "CC-BY-NC-SA 4.0", results: hits }));
const ddgChallenge = () => page("Unfortunately, bots use DuckDuckGo too. Please complete the following challenge", 202);

const HIT = { title: "Ada Lovelace", url: "https://ada.example/", description: "Mathematician." };
const JUNK = { title: "Fireplace manual", url: "https://fire.example/", description: "Installation guide." };

/** Answers per engine; an engine that is not listed must not be asked. */
function engines(answers: { ddg?: Answer; bing?: Answer; marginalia?: Answer; brave?: Answer }) {
  fetchMock.mockImplementation(async (input: string) => {
    const host = new URL(input).hostname;
    const answer = { "html.duckduckgo.com": answers.ddg, "www.bing.com": answers.bing, "api2.marginalia-search.com": answers.marginalia, "api.search.brave.com": answers.brave }[host];
    if (!answer) throw new Error(`unexpected fetch: ${input}`);
    return answer();
  });
}
const asked = () => fetchMock.mock.calls.map(([url]) => new URL(String(url)).hostname);

describe("search with an API key", () => {
  it("uses only the API when it answers", async () => {
    engines({ brave: () => page(JSON.stringify({ web: { results: [{ title: "T", url: "https://x.test", description: "D" }] } })) });
    expect(await webSearch("anything", 8, { provider: "brave", apiKey: "k" })).toEqual([{ title: "T", url: "https://x.test", description: "D" }]);
    expect(asked()).toEqual(["api.search.brave.com"]);
  });

  it("falls back to DuckDuckGo when the API fails", async () => {
    engines({ brave: () => page("nope", 500), ddg: () => ddgPage([HIT]) });
    expect(await webSearch("ada lovelace", 8, { provider: "brave", apiKey: "k" })).toEqual([HIT]);
  });
});

describe("search without a key", () => {
  it("fetches DuckDuckGo's page directly and stops there when it answers", async () => {
    engines({
      ddg: () =>
        ddgPage([
          { title: "Ada <b>Lovelace</b> &#183; Bio", url: "https://ada.example/?a=1&b=2", description: "The <b>first</b> programmer&#x27;s life." },
          { title: "An ad", url: "https://duckduckgo.com/y.js?ad=1" },
          { title: "Same page again", url: "https://ada.example/?a=1&b=2" },
          HIT,
        ]),
    });
    expect(await webSearch("who is ada lovelace?")).toEqual([
      { title: "Ada Lovelace · Bio", url: "https://ada.example/?a=1&b=2", description: "The first programmer's life." },
      HIT,
    ]);
    // Question words are dropped from the query.
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(["https://html.duckduckgo.com/html/?q=ada+lovelace"]);
  });

  it("tries the next engine when DuckDuckGo blocks, fails or finds nothing", async () => {
    for (const ddg of [ddgChallenge, () => page("oops", 500), () => ddgPage([]), () => Promise.reject(new Error("timed out"))]) {
      __clearSearchCache();
      engines({ ddg, bing: () => bingPage([HIT]) });
      expect(await webSearch("ada lovelace")).toEqual([HIT]);
    }
  });

  it("drops unrelated results and never caches them", async () => {
    engines({ ddg: ddgChallenge, bing: () => bingPage([JUNK]), marginalia: () => marginalia([JUNK, HIT]) });
    expect(await webSearch("ada lovelace")).toEqual([HIT]);

    __clearSearchCache();
    engines({ ddg: ddgChallenge, bing: () => bingPage([JUNK]), marginalia: () => marginalia([]) });
    await expect(webSearch("ada lovelace")).rejects.toThrow(/Bing returned unrelated results/);
    engines({ bing: () => bingPage([HIT]) });
    expect(await webSearch("ada lovelace")).toEqual([HIT]);
  });

  it("needs both words of a name, not just one", async () => {
    const half = { title: "ADA.gov", url: "https://ada.gov/", description: "The Americans with Disabilities Act." };
    engines({ ddg: ddgChallenge, bing: () => bingPage([half]), marginalia: () => marginalia([half, HIT]) });
    expect(await webSearch("who is Ada Lovelace?")).toEqual([HIT]);
  });

  it("matches names inside addresses, but not short words by accident", async () => {
    const profile = { title: "Profile", url: "https://code.example/adalovelace", description: "" };
    const accident = { title: "Canada maps", url: "https://maps.example/", description: "Roads." };
    engines({ ddg: ddgChallenge, bing: () => bingPage([accident, profile]) });
    expect(await webSearch("ada lovelace")).toEqual([profile]);
  });

  it("keeps results for languages written without spaces", async () => {
    engines({ ddg: ddgChallenge, bing: () => bingPage([JUNK]) });
    expect(await webSearch("東京の天気")).toEqual([JUNK]);
  });

  it("leaves a blocked engine alone for ten minutes", async () => {
    vi.useFakeTimers();
    engines({ ddg: ddgChallenge, bing: () => bingPage([HIT]) });
    await webSearch("ada lovelace");
    fetchMock.mockClear();
    await webSearch("ada lovelace books");
    expect(asked()).toEqual(["www.bing.com"]);

    await vi.advanceTimersByTimeAsync(10 * 60 * 1_000);
    fetchMock.mockClear();
    await webSearch("ada lovelace letters");
    expect(asked()).toEqual(["html.duckduckgo.com", "www.bing.com"]);
  });

  it("says it was blocked instead of claiming there are no results", async () => {
    engines({ ddg: ddgChallenge, bing: () => page("Please solve this captcha"), marginalia: () => page("", 503) });
    await expect(webSearch("ada lovelace")).rejects.toThrow(/unavailable.*DuckDuckGo blocked.*Bing asked for a bot check.*Marginalia blocked.*does not mean that nothing exists/);
  });

  it("returns no results only when every engine answered with none", async () => {
    engines({ ddg: () => ddgPage([]), bing: () => bingPage([]), marginalia: () => marginalia([]) });
    expect(await webSearch("ada lovelace")).toEqual([]);
  });

  it("serves a repeated query from the cache for ten minutes", async () => {
    vi.useFakeTimers();
    engines({ ddg: () => ddgPage([HIT]) });
    await webSearch("ada lovelace");
    await vi.advanceTimersByTimeAsync(10 * 60 * 1_000 - 1);
    expect(await webSearch("Ada  Lovelace")).toEqual([HIT]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    await webSearch("ada lovelace");
    expect(fetchMock).toHaveBeenCalledTimes(2);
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
