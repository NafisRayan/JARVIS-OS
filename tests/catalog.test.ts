import { describe, expect, it } from "vitest";
import { filterTools, groupByCategory, toolSeed, TOOLS } from "@/components/os/tools/catalog";

describe("tool catalog", () => {
  it("filters by title, category and tag, case-insensitively", () => {
    expect(filterTools("gmail").map((t) => t.title)).toEqual(["GMAIL"]);
    expect(filterTools("research").length).toBeGreaterThanOrEqual(4);
    expect(filterTools("cron").map((t) => t.title)).toEqual(["SCHEDULED AGENTS"]);
    expect(filterTools("  ")).toHaveLength(TOOLS.length);
  });

  it("groups by category in catalog order", () => {
    const cats = groupByCategory(TOOLS).map(([c]) => c);
    expect(cats).toEqual(["RESEARCH", "GENERATE", "KNOWLEDGE", "LIFE", "CONNECT", "SYSTEM"]);
  });

  it("maps a tile title to its seed prompt", () => {
    expect(toolSeed("WEATHER")).toBe("What's the weather?");
    expect(toolSeed("nope")).toBe("");
  });
});
