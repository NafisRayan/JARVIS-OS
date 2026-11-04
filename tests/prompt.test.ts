import { describe, expect, it } from "vitest";
import { buildResearchPrompt, buildSystemPrompt } from "@/lib/agent/prompt";

const NOW = new Date("2026-11-03T12:00:00.000Z");

describe("buildSystemPrompt", () => {
  it("includes persona, date and spoken-style rules", () => {
    const p = buildSystemPrompt({ toolCapable: true, visionCapable: true, now: NOW });
    expect(p).toContain("JARVIS");
    expect(p).toContain('"sir"');
    expect(p).toContain("2026-11-03T12:00:00.000Z");
    expect(p).toContain("read aloud");
  });

  it("lists tool families when tool capable", () => {
    const p = buildSystemPrompt({ toolCapable: true, visionCapable: false, now: NOW });
    expect(p).toContain("news headlines");
    expect(p).toContain("weather");
    expect(p).toContain("Gmail");
    expect(p).toContain("remember");
    expect(p).toContain("skill_<name>");
    expect(p).toContain("never claim to have viewed one");
  });

  it("explains offline tools when model lacks tool support", () => {
    const p = buildSystemPrompt({ toolCapable: false, visionCapable: true, now: NOW });
    expect(p).toContain("Tool calling is disabled");
    expect(p).not.toContain("skill_<name>");
  });

  it("injects memories when provided", () => {
    const p = buildSystemPrompt({
      toolCapable: true,
      visionCapable: true,
      now: NOW,
      memories: ["Prefers decaf espresso", "Runs the Malibu mansion"],
    });
    expect(p).toContain("Long-term memories");
    expect(p).toContain("- Prefers decaf espresso");
    expect(p).toContain("- Runs the Malibu mansion");
  });

  it("omits the memory section when none exist", () => {
    const p = buildSystemPrompt({ toolCapable: true, visionCapable: true, now: NOW });
    expect(p).not.toContain("Long-term memories");
  });
});

describe("buildResearchPrompt", () => {
  it("requires multi-hop research, cross-checking and citations", () => {
    const p = buildResearchPrompt(NOW);
    expect(p).toContain("DEEP RESEARCH");
    expect(p).toContain("sub-questions");
    expect(p).toContain("read_web_page");
    expect(p).toContain("two independent sources");
    expect(p).toContain("(per example.com");
    expect(p).toContain("Never fabricate sources");
    expect(p).toContain("2026-11-03T12:00:00.000Z");
  });
});
