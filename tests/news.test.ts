import { describe, expect, it } from "vitest";
import { parseFeed } from "@/lib/tools/news";

const RSS = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
  <title>BBC News</title>
  <item>
    <title>First headline</title>
    <link>https://example.com/1</link>
    <description>&lt;p&gt;Body one&lt;/p&gt;</description>
    <pubDate>Tue, 28 Oct 2026 10:00:00 GMT</pubDate>
  </item>
  <item>
    <title>Second headline</title>
    <link>https://example.com/2</link>
    <description>Body two</description>
    <pubDate>Tue, 28 Oct 2026 09:00:00 GMT</pubDate>
  </item>
</channel></rss>`;

const ATOM = `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <entry>
    <title>Atom entry</title>
    <link href="https://example.com/a" />
    <summary>Atom summary</summary>
    <updated>2026-10-28T12:00:00Z</updated>
  </entry>
</feed>`;

describe("parseFeed", () => {
  it("parses RSS items", () => {
    const items = parseFeed(RSS, "example.com");
    expect(items).toHaveLength(2);
    expect(items[0].title).toBe("First headline");
    expect(items[0].link).toBe("https://example.com/1");
    expect(items[0].summary).toBe("Body one");
    expect(items[0].date).toContain("2026");
  });

  it("parses Atom entries", () => {
    const items = parseFeed(ATOM, "example.org");
    expect(items).toHaveLength(1);
    expect(items[0].title).toBe("Atom entry");
    expect(items[0].link).toBe("https://example.com/a");
    expect(items[0].summary).toBe("Atom summary");
  });

  it("returns empty for junk input", () => {
    expect(parseFeed("not xml", "x")).toEqual([]);
  });
});
