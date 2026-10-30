import { describe, expect, it } from "vitest";
import { buildGreeting, timeOfDay } from "@/lib/greeting";
import { buildSystemPrompt } from "@/lib/agent/prompt";
import { getToolDefs } from "@/lib/agent/tools";

describe("timeOfDay", () => {
  it("maps hours", () => {
    expect(timeOfDay(8)).toBe("morning");
    expect(timeOfDay(13)).toBe("afternoon");
    expect(timeOfDay(19)).toBe("evening");
    expect(timeOfDay(2)).toBe("night");
  });
});

describe("buildGreeting", () => {
  const headlines = [
    { title: "Story A", link: "", summary: "", source: "", date: "" },
    { title: "Story B", link: "", summary: "", source: "", date: "" },
    { title: "Story C", link: "", summary: "", source: "", date: "" },
  ];

  it("greets with headlines and offers the news", () => {
    const text = buildGreeting(new Date("2026-10-30T09:30:00"), headlines);
    expect(text).toContain("Good morning, sir.");
    expect(text).toContain("Story A");
    expect(text).toContain("Story C");
    expect(text).toContain("Shall I read the full news?");
  });

  it("handles no headlines gracefully", () => {
    const text = buildGreeting(new Date("2026-10-30T09:30:00"), []);
    expect(text).toContain("Good morning, sir.");
    expect(text).toContain("news");
  });
});

describe("buildSystemPrompt", () => {
  it("describes offline tools when toolCapable is false", () => {
    const prompt = buildSystemPrompt({ toolCapable: false, visionCapable: false, now: new Date() });
    expect(prompt).toContain("Tool calling is disabled");
  });

  it("lists tool powers when toolCapable is true", () => {
    const prompt = buildSystemPrompt({ toolCapable: true, visionCapable: true, now: new Date() });
    expect(prompt).toContain("tools for");
  });

  it("never claims vision when disabled", () => {
    const prompt = buildSystemPrompt({ toolCapable: true, visionCapable: false, now: new Date() });
    expect(prompt).toContain("cannot see images");
  });
});

describe("getToolDefs", () => {
  it("returns no tools when disabled", () => {
    expect(getToolDefs(false)).toHaveLength(0);
  });

  it("returns the full registry when enabled", () => {
    const defs = getToolDefs(true);
    const names = defs.map((d) => d.function.name);
    expect(names).toContain("get_news");
    expect(names).toContain("web_search");
    expect(names).toContain("create_email_draft");
    expect(names).toContain("add_todo");
    for (const def of defs) {
      expect(def.type).toBe("function");
      expect(typeof def.function.name).toBe("string");
      expect(typeof def.function.description).toBe("string");
    }
  });
});
