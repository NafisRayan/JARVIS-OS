import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { getSettings } from "@/lib/settings";

export type Skill = {
  name: string;
  description: string;
  instructions: string;
};

/**
 * Load agentskills.io-style skills from `<repo>/skills/<name>/SKILL.md`.
 * Frontmatter (--- name/description ---) followed by markdown instructions.
 * Invalid files are skipped, never thrown — one bad skill must not break chat.
 */
export async function loadSkills(dir = join(process.cwd(), "skills")): Promise<Skill[]> {
  let entries: string[];
  try {
    entries = await readdir(dir);
  } catch {
    return [];
  }
  const skills: Skill[] = [];
  for (const entry of entries) {
    try {
      const raw = await readFile(join(dir, entry, "SKILL.md"), "utf8");
      const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(raw);
      if (!match) continue;
      const get = (key: string) =>
        new RegExp(`^${key}\\s*:\\s*(.+)$`, "m").exec(match[1])?.[1]?.trim() ?? "";
      const name = get("name") || entry;
      const description = get("description");
      const instructions = match[2].trim();
      if (name && instructions) skills.push({ name, description, instructions });
    } catch {
      // not a skill dir (no SKILL.md) — skip
    }
  }
  return skills;
}

/** Load skills minus the ones disabled in Settings (`settings.disabledSkills`). */
export async function loadEnabledSkills(dir = join(process.cwd(), "skills")): Promise<Skill[]> {
  const settings = await getSettings();
  let disabled: string[] = [];
  try {
    const parsed = JSON.parse(settings.disabledSkills);
    if (Array.isArray(parsed)) disabled = parsed.filter((s) => typeof s === "string");
  } catch {
    // keep empty
  }
  const all = await loadSkills(dir);
  return all.filter((s) => !disabled.includes(s.name));
}

/** Turn skills into dynamic tools exposed to the agent. */
export function skillToolName(skillName: string) {
  const slug = skillName.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  return `skill_${slug}`;
}
