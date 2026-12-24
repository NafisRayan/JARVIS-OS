import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import type { UIMessage } from "ai";
import { wrapLines } from "@/lib/share-card";
import { shortcutFor } from "@/lib/shortcuts";
import { truncateForContext, isSupportedAttachment } from "@/lib/attachments";
import { parseStoryboard, MAX_SCENES } from "@/lib/film";
import { toolNameFor, slug } from "@/lib/mcp";
import { genParams } from "@/lib/providers";
import { DICTS, en } from "@/lib/i18n/dict";
import { translate, dirFor } from "@/lib/i18n";
import { replyLanguageInstruction } from "@/lib/i18n/reply-language";
import { attachVersions, selectVersion, approvalExpired, stampApprovals, APPROVAL_TTL_MS } from "@/components/chat/parity/ChatExtras";
import { diffWords } from "@/components/data/diff-words";

const msg = (id: string, role: "user" | "assistant", text: string, metadata?: unknown): UIMessage => ({
  id,
  role,
  parts: [{ type: "text", text }],
  ...(metadata ? { metadata } : {}),
});

describe("share card layout (2.6)", () => {
  const measure = (s: string) => s.length * 10;
  it("wraps by width and truncates at the line limit", () => {
    expect(wrapLines("aa bb cc dd", 50, measure, 10)).toEqual(["aa bb", "cc dd"]);
    const out = wrapLines("one two three four five six", 40, measure, 2);
    expect(out).toHaveLength(2);
    expect(out[1].endsWith("…")).toBe(true);
  });
});

describe("shortcuts (2.7)", () => {
  const ctx = { inComposer: true, composerEmpty: false, streaming: false };
  it("maps keys", () => {
    expect(shortcutFor({ key: "Enter" }, ctx)).toBe("send");
    expect(shortcutFor({ key: "Enter", shiftKey: true }, ctx)).toBe("newline");
    expect(shortcutFor({ key: "k", ctrlKey: true }, ctx)).toBe("new_chat");
    expect(shortcutFor({ key: "/", metaKey: true }, ctx)).toBe("focus_composer");
    expect(shortcutFor({ key: "Escape" }, { ...ctx, streaming: true })).toBe("stop");
    expect(shortcutFor({ key: "Escape" }, ctx)).toBeNull();
    expect(shortcutFor({ key: "ArrowUp" }, { ...ctx, composerEmpty: true })).toBe("edit_last");
    expect(shortcutFor({ key: "Enter", isComposing: true }, ctx)).toBeNull();
  });
});

describe("versions + approvals (2.4 / 4.5)", () => {
  it("regenerate carries old answers as versions; selection swaps parts", () => {
    const prev = msg("a1", "assistant", "first answer");
    const after = [msg("u1", "user", "q"), msg("a2", "assistant", "second answer")];
    const withV = attachVersions(after, prev);
    const meta = withV[1].metadata as { versions: unknown[]; versionIndex: number };
    expect(meta.versions).toHaveLength(2);
    expect(meta.versionIndex).toBe(1);
    const back = selectVersion(withV, "a2", 0);
    expect((back[1].parts[0] as { text: string }).text).toBe("first answer");
    expect(attachVersions(after, after[1])).toBe(after);
  });

  it("pending approvals are stamped once and expire after 30 min", () => {
    const pending = {
      id: "a",
      role: "assistant",
      parts: [{ type: "tool-send_email", toolCallId: "t", state: "approval-requested", input: {}, approval: { id: "ap" } }],
    } as unknown as UIMessage;
    const stamped = stampApprovals([pending])!;
    expect(stamped).not.toBeNull();
    expect(stampApprovals(stamped)).toBeNull();
    const at = (stamped[0].metadata as { approvalAt: number }).approvalAt;
    expect(approvalExpired(stamped[0], at + 1000)).toBe(false);
    expect(approvalExpired(stamped[0], at + APPROVAL_TTL_MS + 1)).toBe(true);
  });
});

describe("attachments (5.4)", () => {
  it("accepts pdf/code/text, truncates to 25% of the window", () => {
    expect(isSupportedAttachment("a.pdf", "application/pdf")).toBe(true);
    expect(isSupportedAttachment("main.rs", "")).toBe(true);
    expect(isSupportedAttachment("movie.mp4", "video/mp4")).toBe(false);
    const t = truncateForContext("x".repeat(100_000), 8192);
    expect(t.truncated).toBe(true);
    expect(t.text.length).toBeLessThan(8192 * 4 * 0.25 + 50);
    expect(truncateForContext("short", 8192)).toEqual({ text: "short", truncated: false });
  });
});

describe("film storyboard (5.2)", () => {
  it("parses JSON, clamps scenes, falls back to lines", () => {
    const json = JSON.stringify(Array.from({ length: 9 }, (_, i) => ({ prompt: `scene ${i} description`, durationSec: 8 })));
    const s = parseStoryboard(`Here: ${json}`);
    expect(s).toHaveLength(MAX_SCENES);
    expect(s[0].durationSec).toBe(8);
    expect(parseStoryboard(json, 3)).toHaveLength(3);
    expect(parseStoryboard("1. a wide shot of the city at dawn\n2. close-up of a cat on a roof")).toHaveLength(2);
  });
});

describe("MCP (4.4)", () => {
  it("namespaces tool names", () => {
    expect(toolNameFor("My GitHub", "create_issue")).toBe("mcp_my_github_create_issue");
    expect(slug("!!!")).toBe("server");
    expect(toolNameFor("x".repeat(80), "y".repeat(80)).length).toBeLessThanOrEqual(64);
  });

  it("merges tools, flags write tools, survives a dead server", async () => {
    vi.resetModules();
    vi.doMock("@/db", () => ({
      db: {
        select: () => ({
          from: () => ({
            orderBy: async () => [
              { id: 1, name: "good", transport: "http", url: "https://a.example/mcp", headers: "", oauth: "", enabled: true, writeTools: '["create"]' },
              { id: 2, name: "dead", transport: "http", url: "https://b.example/mcp", headers: "", oauth: "", enabled: true, writeTools: "[]" },
              { id: 3, name: "off", transport: "http", url: "https://c.example/mcp", headers: "", oauth: "", enabled: false, writeTools: "[]" },
            ],
          }),
        }),
      },
    }));
    const { loadMcpTools } = await import("@/lib/mcp");
    const connect = vi.fn(async (cfg: { transport: { url: string } }) => {
      if (cfg.transport.url.includes("b.example")) throw new Error("ECONNREFUSED");
      return { tools: async () => ({ create: { description: "c" }, read: { description: "r" } }), close: async () => {} };
    });
    const out = await loadMcpTools(connect as never);
    expect(Object.keys(out.tools).sort()).toEqual(["mcp_good_create", "mcp_good_read"]);
    expect(out.writeTools).toEqual(["mcp_good_create"]);
    expect(out.unavailable).toEqual(["dead"]);
    expect(connect).toHaveBeenCalledTimes(2);
    vi.doUnmock("@/db");
  });
});

describe("generation params (2.1)", () => {
  it("clamps and drops unknown keys", () => {
    expect(genParams({ temperature: 9, topP: -1, maxOutputTokens: 5, junk: 1 })).toEqual({ temperature: 2, topP: 0, maxOutputTokens: 16 });
    expect(genParams({})).toEqual({});
    expect(genParams({ temperature: "hot" as unknown as number })).toEqual({});
  });
});

describe("i18n (9.2)", () => {
  it("every locale defines every English key", () => {
    const keys = Object.keys(en).sort();
    for (const [code, dict] of Object.entries(DICTS)) expect(Object.keys(dict).sort(), code).toEqual(keys);
  });
  it("falls back to English, interpolates, sets RTL for Arabic", () => {
    expect(translate("xx", "chat.newChat")).toBe("New chat");
    expect(translate("en", "thinking.label", { s: 3 })).toBe("Thought for 3s");
    expect(translate("bn", "chat.newChat")).toBe("নতুন চ্যাট");
    expect(dirFor("ar")).toBe("rtl");
    expect(dirFor("en")).toBe("ltr");
    expect(replyLanguageInstruction("bn")).toContain("Bangla");
    expect(replyLanguageInstruction("en")).toBe("");
  });
});

describe("theme contrast (9.1)", () => {
  const css = readFileSync("src/app/globals.css", "utf8");
  const lightAt = css.indexOf(':root[data-theme="light"] {');
  const dark = css.slice(0, lightAt);
  const light = css.slice(lightAt);
  /** Relative luminance of a `#rrggbb` or `oklch(L C H)` token. */
  const lum = (block: string, name: string): number => {
    const raw = block.match(new RegExp(`${name}:\\s*([^;]+);`))?.[1] ?? "";
    if (raw.startsWith("#")) {
      const c = [1, 3, 5].map((i) => parseInt(raw.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
      return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    }
    const ok = raw.match(/^oklch\(([\d.]+) ([\d.]+) ([\d.]+)\)$/);
    if (!ok) throw new Error(`no opaque colour for ${name}: "${raw}"`);
    const [L, C, H] = ok.slice(1).map(Number);
    const a = C * Math.cos((H * Math.PI) / 180);
    const b = C * Math.sin((H * Math.PI) / 180);
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    const rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map((x) => Math.min(1, Math.max(0, x)));
    return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
  };
  const PAIRS = [
    ["--foreground", "--background"],
    ["--muted-foreground", "--background"],
    ["--muted-foreground", "--card"],
    ["--card-foreground", "--card"],
    ["--primary-foreground", "--primary"],
    ["--secondary-foreground", "--secondary"],
    ["--destructive", "--background"],
    ["--color-tools-bright", "--color-tools-bg"],
    ["--color-tools-grey", "--color-tools-bg"],
    ["--color-tools-soft", "--color-tools-panel"],
    ["--color-tools-ink", "--color-tools-bright"],
  ] as const;
  it.each(PAIRS.flatMap(([fg, bg]) => [["dark", fg, bg], ["light", fg, bg]] as const))("%s: %s on %s ≥ 4.5:1", (theme, fg, bg) => {
    const block = theme === "dark" ? dark : light;
    const [x, y] = [lum(block, fg), lum(block, bg)].sort((p, q) => q - p);
    expect((x + 0.05) / (y + 0.05)).toBeGreaterThanOrEqual(4.5);
  });
});

describe("writing diff (6.1)", () => {
  it("marks added and removed words", () => {
    const d = diffWords("the quick fox", "the slow fox");
    expect(d.filter((p) => p.t === "del").map((p) => p.w)).toEqual(["quick"]);
    expect(d.filter((p) => p.t === "add").map((p) => p.w)).toEqual(["slow"]);
  });
});

describe("keyed web search (4.2)", () => {
  it("sends the Brave token header and falls back to DuckDuckGo on 429", async () => {
    vi.resetModules();
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.startsWith("https://api.search.brave.com")) {
        expect((init?.headers as Record<string, string>)["X-Subscription-Token"]).toBe("brave-key");
        return new Response(JSON.stringify({ web: { results: [{ title: "T", url: "https://t.example", description: "<b>d</b>" }] } }), { status: 200 });
      }
      return new Response("rate", { status: 429 });
    });
    vi.stubGlobal("fetch", fetchMock);
    const { braveSearch, tavilySearch } = await import("@/lib/tools/search");
    expect(await braveSearch("q", "brave-key")).toEqual([{ title: "T", url: "https://t.example", description: "d" }]);
    await expect(tavilySearch("q", "k")).rejects.toThrow(/429/);
    vi.unstubAllGlobals();
  });
});
