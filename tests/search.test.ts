import { describe, expect, it } from "vitest";
import { stripTags, fetchPageText } from "@/lib/tools/search";

describe("stripTags", () => {
  it("removes tags and decodes entities", () => {
    expect(stripTags("<p>Hello &amp; &#39;world&#39;</p>")).toBe("Hello & 'world'");
  });

  it("collapses whitespace", () => {
    expect(stripTags("<div>a</div>\n\n<div>b</div>")).toBe("a b");
  });
});

describe("fetchPageText", () => {
  it("extracts title and text from html", async () => {
    const html =
      "<html><head><title>Test Page</title><script>evil()</script></head><body><main><p>Real content here</p></main></body></html>";
    const fetchMock = async () =>
      new Response(html, {
        status: 200,
        headers: { "content-type": "text/html" },
      });
    const original = globalThis.fetch;
    globalThis.fetch = fetchMock as typeof fetch;
    try {
      const out = await fetchPageText("https://example.com/x");
      expect(out).toContain("# Test Page");
      expect(out).toContain("Real content here");
      expect(out).not.toContain("evil()");
    } finally {
      globalThis.fetch = original;
    }
  });

  it("rejects non-text content types", async () => {
    const fetchMock = async () =>
      new Response("%PDF", { status: 200, headers: { "content-type": "application/pdf" } });
    const original = globalThis.fetch;
    globalThis.fetch = fetchMock as typeof fetch;
    try {
      await expect(fetchPageText("https://example.com/file.pdf")).rejects.toThrow(
        "unsupported content-type",
      );
    } finally {
      globalThis.fetch = original;
    }
  });
});
