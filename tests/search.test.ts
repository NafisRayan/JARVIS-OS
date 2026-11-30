import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { webSearch } from "@/lib/tools/search";

const searchMock = vi.fn();
const fetchMock = vi.fn();

vi.mock("duck-duck-scrape", () => ({
  SafeSearchType: { OFF: -1 },
  search: (...args: unknown[]) => searchMock(...args),
}));

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  fetchMock.mockReset();
  searchMock.mockReset();
  vi.unstubAllGlobals();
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

describe("webSearch fallbacks", () => {
  it("returns scraped results without hitting any fallback endpoint", async () => {
    searchMock.mockResolvedValue({
      noResults: false,
      results: [{ title: "T", url: "https://x.test", description: "<b>D</b>" }],
    });

    const results = await webSearch("anything");

    expect(results).toEqual([{ title: "T", url: "https://x.test", description: "D" }]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("treats an empty scrape as a block and recovers via the lite endpoint", async () => {
    // DDG anomaly blocks parse as "no results" instead of throwing.
    searchMock.mockResolvedValue({ noResults: true, results: [] });
    // html endpoint: blocked/empty page (no result anchors).
    fetchMock.mockResolvedValueOnce(htmlEndpoint("<html><body>Anomaly</body></html>"));
    // lite endpoint: healthy results.
    fetchMock.mockResolvedValueOnce(htmlEndpoint(liteResultsPage()));

    const results = await webSearch("nafis rayan");

    expect(results).toHaveLength(2);
    expect(results[0]).toEqual({
      title: "NafisRayan · GitHub",
      url: "https://github.com/NafisRayan",
      description: "A part-time software engineer.",
    });
    expect(results[1].url).toBe("https://bd.linkedin.com/in/nafisrayan");
    const [htmlCall, liteCall] = fetchMock.mock.calls as unknown as [string, unknown][];
    expect(String(htmlCall[0])).toContain("html.duckduckgo.com");
    expect(String(liteCall[0])).toContain("lite.duckduckgo.com");
  });

  it("throws a rate-limit error when every endpoint fails", async () => {
    searchMock.mockRejectedValue(new Error("anomaly"));
    fetchMock.mockResolvedValue(htmlEndpoint("<html></html>", 429));

    await expect(webSearch("anything")).rejects.toThrow(/temporarily unavailable/);
  });
});
