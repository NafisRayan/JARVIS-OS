"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { useConfirm } from "@/components/shared/confirm";
import { Hint, IconButton, ListBody, ListRow, SectionCard, Status } from "@/components/shared/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { JSON_HEADERS, errorText, getJson, listOf, readJson, useResource } from "../api";

type Skill = { name: string; description: string };

async function loadSkills(signal?: AbortSignal) {
  const body = await getJson<{ skills?: Skill[]; disabled?: string[] }>("/api/skills", signal);
  return { skills: body.skills ?? [], disabled: body.disabled ?? [] };
}

export function useSkills(active: boolean) {
  const confirm = useConfirm();
  const res = useResource(loadSkills, active);
  const [repo, setRepo] = useState("");
  const [installing, setInstalling] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [status, setStatus] = useState("");

  async function refresh() {
    if (!(await res.reload())) setStatus("Failed to reload skills");
  }

  async function install() {
    const r = repo.trim();
    if (!/^[^/\s]+\/[^/\s]+$/.test(r)) {
      setStatus("Enter a repo as owner/repo");
      return;
    }
    setInstalling(true);
    setStatus("Installing…");
    try {
      const response = await fetch("/api/skills", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ repo: r }) });
      const body = await readJson<{ installed?: string; error?: string }>(response);
      if (response.ok) {
        setRepo("");
        setStatus(`Installed skill: ${body?.installed ?? r}`);
        await refresh();
      } else setStatus(errorText(body, "Install failed"));
    } catch {
      setStatus("Install failed — network error");
    } finally {
      setInstalling(false);
    }
  }

  async function remove(name: string) {
    if (!(await confirm({ title: "Remove skill?", body: `“${name}” will be uninstalled.`, confirmLabel: "Remove", danger: true }))) return;
    setBusy(name);
    try {
      const response = await fetch("/api/skills", { method: "DELETE", headers: JSON_HEADERS, body: JSON.stringify({ name }) });
      setStatus(response.ok ? `Removed ${name}` : errorText(await readJson<{ error?: string }>(response), "Remove failed"));
      await refresh();
    } catch {
      setStatus("Remove failed — network error");
    } finally {
      setBusy(null);
    }
  }

  /** PUTs only `disabledSkills` — never the rest of the (possibly unsaved)
   * form. The switch moves at once and moves back if the save fails. */
  async function toggle(name: string) {
    if (!res.data) return;
    const prev = res.data.disabled;
    const wasDisabled = prev.includes(name);
    const next = wasDisabled ? prev.filter((n) => n !== name) : [...prev, name];
    const show = (disabled: string[]) => res.update((d) => ({ ...d, disabled }));
    show(next);
    setBusy(name);
    try {
      const response = await fetch("/api/settings", {
        method: "PUT",
        headers: JSON_HEADERS,
        body: JSON.stringify({ disabledSkills: JSON.stringify(next) }),
      });
      if (response.ok) setStatus(`${name} ${wasDisabled ? "enabled" : "disabled"}`);
      else {
        show(prev);
        setStatus(errorText(await readJson<{ error?: string }>(response), "Save failed"));
      }
    } catch {
      show(prev);
      setStatus("Save failed — network error");
    } finally {
      setBusy(null);
    }
  }

  return { ...res, repo, setRepo, installing, busy, status, install, remove, toggle };
}

/** Installed SKILL.md playbooks: install from GitHub, enable/disable, remove. */
export function SkillsSection({ skills }: { skills: ReturnType<typeof useSkills> }) {
  const disabled = skills.data?.disabled ?? [];
  return (
    <SectionCard
      title="Skills"
      description="Playbooks the agent can follow, installed from any GitHub repo's SKILL.md (owner/repo, default branch). Disabled skills stay installed but are hidden from the agent."
    >
      <ListBody state={listOf(skills.state, (d) => d.skills)} loading={skills.loading} retry={skills.retry} noun="skills" empty="No skills installed.">
        {(items) =>
          items.map((s) => (
            <ListRow key={s.name}>
              <div className="min-w-0 flex-1">
                <p className="break-all">{s.name}</p>
                {s.description && <Hint className="break-words">{s.description}</Hint>}
              </div>
              <Switch
                aria-label={`Enable ${s.name}`}
                checked={!disabled.includes(s.name)}
                disabled={skills.busy === s.name}
                onCheckedChange={() => void skills.toggle(s.name)}
              />
              <IconButton label={`Remove skill ${s.name}`} onClick={() => void skills.remove(s.name)} disabled={skills.busy === s.name}>
                <Trash2 aria-hidden />
              </IconButton>
            </ListRow>
          ))
        }
      </ListBody>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void skills.install();
        }}
      >
        <Input
          value={skills.repo}
          onChange={(e) => skills.setRepo(e.target.value)}
          placeholder="owner/repo (SKILL.md at repo root)"
          aria-label="Skill repository (owner/repo)"
          autoComplete="off"
          spellCheck={false}
          className="min-w-0 flex-1"
        />
        <Button type="submit" disabled={skills.installing}>
          {skills.installing ? "Installing…" : "Install"}
        </Button>
      </form>
      <Status>{skills.status}</Status>
    </SectionCard>
  );
}
