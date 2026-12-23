"use client";

import type { SkillShape } from "./api";
import { Check, GhostBtn, InlineInput } from "../fields";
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
              <Check label="on" className="gap-1 text-xs" checked={!p.disabledSkills.includes(skill.name)} onChange={() => p.onToggleDisabled(skill.name)} />
              <GhostBtn
                onClick={() => {
                  void confirm({ title: "Remove skill?", body: skill.name, confirmLabel: "Remove", danger: true }).then((ok) => ok && p.onDelete(skill.name));
                }}
              >
                Remove
              </GhostBtn>
            </div>
          </div>
        ))}
      </div>
      <div className="flex flex-col gap-2 border-t border-border pt-3 sm:flex-row">
        <InlineInput value={p.repo} onChange={(e) => p.onRepoChange(e.target.value)} placeholder="owner/repo (SKILL.md at repo root)" />
        <GhostBtn onClick={p.onInstall} className="shrink-0 self-start py-2 sm:py-1.5">
          Install
        </GhostBtn>
      </div>
      {p.message && <p className="text-xs text-muted">{p.message}</p>}
    </>
  );
}
