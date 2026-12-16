import { describe, expect, it, vi } from "vitest";
import type { UIMessage } from "ai";
import { computeMeta, formatMeta } from "@/lib/gen-meta";
import { compactIfNeeded, clearCompactionCache, estimateTokens, KEEP_RECENT } from "@/lib/compaction";
import { cleanRewrite, instructionFor, isWritingMode } from "@/lib/writing";
import { decryptSecret, encryptSecret, isEncrypted, encryptJson, decryptJson } from "@/lib/crypto";
import { scrub } from "@/lib/logbuf";
import { applyStyle, checkImagePrompt, detectImageIntent } from "@/lib/image-styles";
import { adviceFor, classifyProviderError } from "@/lib/advice";
import { selectTools, toolBudget, clearToolEmbedCache } from "@/lib/tool-router";

describe("gen-meta", () => {
  it("computes ttft, tok/s and context %", () => {
    const m = computeMeta({
      startMs: 0, firstTokenMs: 420, endMs: 10_420, inputTokens: 3000, outputTokens: 182,
      contextWindow: 8000, providerName: "OpenRouter", model: "gemma",
    });
    expect(m.ttftMs).toBe(420);
    expect(m.tokPerSec).toBe(18.2);
    expect(m.contextPct).toBe(40);
    expect(formatMeta(m)).toBe("18.2 tok/s · first word 0.42s · 182 tokens · 40% context · OpenRouter (gemma)");
  });
  it("guards zero duration and caps context at 100", () => {
    const m = computeMeta({ startMs: 0, firstTokenMs: 5, endMs: 5, inputTokens: 9e9, outputTokens: 10, contextWindow: 10, providerName: "p", model: "m" });
    expect(m.tokPerSec).toBe(0);
    expect(m.contextPct).toBe(100);
  });
});

const msg = (i: number, text: string): UIMessage => ({ id: `m${i}`, role: i % 2 ? "assistant" : "user", parts: [{ type: "text", text }] });

describe("compaction", () => {
  it("no-op under threshold", async () => {
    const msgs = Array.from({ length: 10 }, (_, i) => msg(i, "hi"));
    const summarize = vi.fn();
    expect(await compactIfNeeded(msgs, 8192, summarize)).toBe(msgs);
    expect(summarize).not.toHaveBeenCalled();
  });
  it("keeps last 6 verbatim + 1 summary and caches the summary", async () => {
    clearCompactionCache();
    const msgs = Array.from({ length: 12 }, (_, i) => msg(i, "x".repeat(4000)));
    const summarize = vi.fn().mockResolvedValue("they talked about x");
    const out = await compactIfNeeded(msgs, 4096, summarize);
    expect(out).toHaveLength(KEEP_RECENT + 1);
    expect(out[0].role).toBe("system");
    expect(out.slice(1)).toEqual(msgs.slice(-KEEP_RECENT));
    await compactIfNeeded(msgs, 4096, summarize);
    expect(summarize).toHaveBeenCalledTimes(1);
    expect(estimateTokens("abcd")).toBe(1);
  });
});

describe("writing", () => {
  it("validates modes", () => {
    expect(isWritingMode("improve")).toBe(true);
    expect(isWritingMode("translate:Bangla")).toBe(true);
    expect(isWritingMode("hack")).toBe(false);
    expect(instructionFor("translate:French")).toContain("French");
  });
  it("strips wrapping quotes and preambles", () => {
    expect(cleanRewrite('"Hello there."')).toBe("Hello there.");
    expect(cleanRewrite("Here is the improved text: Hi.")).toBe("Hi.");
    expect(cleanRewrite("“Quoted”")).toBe("Quoted");
  });
});

describe("crypto", () => {
  it("round-trips and rejects tampering", () => {
    const enc = encryptSecret("sk-secret");
    expect(isEncrypted(enc)).toBe(true);
    expect(enc).not.toContain("sk-secret");
    expect(decryptSecret(enc)).toBe("sk-secret");
    const parts = enc.split(":");
    const ct = Buffer.from(parts[3], "base64");
    ct[0] ^= 1;
    parts[3] = ct.toString("base64");
    expect(() => decryptSecret(parts.join(":"))).toThrow();
  });
  it("passes legacy plaintext and empty through", () => {
    expect(decryptSecret("plain-key")).toBe("plain-key");
    expect(encryptSecret("")).toBe("");
    expect(decryptJson(encryptJson({ a: 1 }), {})).toEqual({ a: 1 });
  });
});

describe("log scrub", () => {
  it("removes keys and bearer tokens", () => {
    const s = scrub('key sk-abcdefghijklmnop Authorization: Bearer abc.def apiKey: "xyz123"');
    expect(s).not.toContain("abcdefghijklmnop");
    expect(s).not.toContain("abc.def");
    expect(s).not.toContain("xyz123");
  });
});

describe("image styles", () => {
  it("applies presets, detects intent, blocks unsafe prompts", () => {
    expect(applyStyle("a cat", "pixel")).toContain("pixel art");
    expect(applyStyle("a cat", "nope")).toBe("a cat");
    expect(detectImageIntent("draw me a dragon")).toBe(true);
    expect(detectImageIntent("generate an image of a castle")).toBe(true);
    expect(detectImageIntent("what's the weather")).toBe(false);
    expect(checkImagePrompt("a sunny beach").ok).toBe(true);
    expect(checkImagePrompt("gore scene").ok).toBe(false);
  });
});

describe("advice", () => {
  it("classifies provider errors", () => {
    expect(classifyProviderError({ statusCode: 401 })).toBe("auth");
    expect(classifyProviderError({ message: "fetch failed", cause: { code: "ECONNREFUSED" } })).toBe("unreachable");
    expect(classifyProviderError({ statusCode: 400, message: "This model's maximum context length is 8192" })).toBe("context_overflow");
    expect(classifyProviderError({ statusCode: 429 })).toBe("rate_limit");
  });
  it("offers a switch to another profile", () => {
    const a = adviceFor("rate_limit", { name: "A", model: "m" }, [{ id: 2, name: "B" }]);
    expect(a.action?.switchToProviderId).toBe(2);
  });
});

describe("tool router", () => {
  const tools = [
    { name: "remember", description: "save a memory" },
    { name: "search_memory", description: "search memories" },
    { name: "web_search", description: "search the web" },
    { name: "get_current_datetime", description: "current date and time" },
    { name: "get_weather", description: "Current weather forecast for a city" },
    ...Array.from({ length: 20 }, (_, i) => ({ name: `tool_${i}`, description: `unrelated thing number ${i}` })),
  ];
  it("caps small-context providers at 12 and keeps always-tools", async () => {
    clearToolEmbedCache();
    const out = await selectTools("weather in Dhaka", tools, toolBudget(8192, tools.length));
    expect(out.length).toBeLessThanOrEqual(12);
    expect(out).toContain("remember");
    expect(out.slice(0, 7)).toContain("get_weather");
  });
  it("returns all tools when budget allows", async () => {
    expect(await selectTools("x", tools, toolBudget(128000, tools.length))).toHaveLength(tools.length);
  });
});
