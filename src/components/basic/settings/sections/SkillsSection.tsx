"use client";

import type { SkillShape } from "./api";
import { btnGhost } from "../fields";
import { useConfirm } from "@/components/chat/parity/ui";

type Props = {
  skills: SkillShape[];
  disabledSkills: string[];
  repo: string;
  message: string;
  onToggleDisabled: (name: string) => void;
  onDelete: (name: string) => void;
  onRepoChange: (v: string) => void;
  onInstall: () => void;
};

/** Skills installed from GitHub repos; disabled ones stay installed but hidden from the agent. */
export function SkillsSection(p: Props) {
  const confirm = useConfirm();
  return (
    <>
      <h2 className="text-sm font-medium text-foreground">Skills</h2>
      <p className="text-xs text-muted">
        Playbooks the agent can follow, installed from any GitHub repo&apos;s SKILL.md
        (owner/repo, default branch). Disabled skills stay installed but are hidden from the agent.
      </p>
      {p.skills.length === 0 && <p className="text-xs text-muted">No skills installed.</p>}
      <div className="space-y-2">
        {p.skills.map((skill) => (
          <div key={skill.name} className="flex flex-col gap-2 rounded-xl border border-border px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <div className="truncate text-sm text-foreground">{skill.name}</div>
              {skill.description && <div className="truncate text-xs text-muted">{skill.description}</div>}
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <label className="flex items-center gap-1 text-xs text-foreground">
                <input type="checkbox" checked={!p.disabledSkills.includes(skill.name)} onChange={() => p.onToggleDisabled(skill.name)} />
                on
              </label>
              <button
                onClick={() => {
                  void confirm({ title: "Remove skill?", body: skill.name, confirmLabel: "Remove", danger: true }).then((ok) => ok && p.onDelete(skill.name));
                }}
                className={btnGhost}
              >
                Remove
              </button>
            </div>
          </div>
        ))}
      </div>
      <div className="flex flex-col gap-2 border-t border-border pt-3 sm:flex-row">
        <input value={p.repo} onChange={(e) => p.onRepoChange(e.target.value)} placeholder="owner/repo (SKILL.md at repo root)" className="w-full min-w-0 flex-1 rounded-xl border border-border bg-input px-3 py-2 text-base outline-none focus:border-foreground md:text-sm" />
        <button onClick={p.onInstall} className="shrink-0 self-start rounded-full border border-border px-3 py-2 text-xs hover:bg-surface-hover sm:py-1.5">
          Install
        </button>
      </div>
      {p.message && <p className="text-xs text-muted">{p.message}</p>}
    </>
  );
}
