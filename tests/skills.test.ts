import { describe, expect, it } from "vitest";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadSkills, skillToolName } from "@/lib/skills";

const dir = join(tmpdir(), "jarvis-skills-test");

function writeSkill(name: string, frontmatter: string, body: string) {
  mkdirSync(join(dir, name), { recursive: true });
  writeFileSync(join(dir, name, "SKILL.md"), `---\n${frontmatter}\n---\n${body}`);
}

describe("skills loader", () => {
  it("loads valid skills with name/description/instructions", async () => {
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    writeSkill(
      "briefing",
      "name: daily-briefing\ndescription: Compose a spoken briefing.",
      "1. Gather events.\n2. Speak the summary.",
    );
    const skills = await loadSkills(dir);
    expect(skills).toEqual([
      {
        name: "daily-briefing",
        description: "Compose a spoken briefing.",
        instructions: "1. Gather events.\n2. Speak the summary.",
      },
    ]);
  });

  it("skips dirs without valid SKILL.md", async () => {
    mkdirSync(join(dir, "empty"), { recursive: true });
    writeFileSync(join(dir, "notes.txt"), "not a skill");
    const skills = await loadSkills(dir);
    expect(skills.map((s) => s.name)).toEqual(["daily-briefing"]);
  });

  it("returns empty for missing dir", async () => {
    expect(await loadSkills(join(dir, "does-not-exist"))).toEqual([]);
  });

  it("slugs skill names into tool names", () => {
    expect(skillToolName("Daily Briefing!")).toBe("skill_daily_briefing");
  });
});
