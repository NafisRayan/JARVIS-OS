"use client";

import { useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { useConfirm } from "@/components/chat/parity/ui";
import { Card, Check, Hint, IconPill, List, Pill, Status, TextInput } from "../fields";
import { JSON_HEADERS, errorText, isAbort, readJson } from "./api";

type Skill = { name: string; description: string };
type SkillsBody = { skills?: Skill[]; disabled?: string[]; error?: string };
type Load = { state: "loading" | "error" } | { state: "ready"; skills: Skill[]; disabled: string[] };

async function fetchSkills(signal?: AbortSignal): Promise<{ skills: Skill[]; disabled: string[] }> {
  const res = await fetch("/api/skills", { signal });
  const body = await readJson<SkillsBody>(res);
  if (!res.ok || !body) throw new Error(errorText(body, `HTTP ${res.status}`));
  return { skills: body.skills ?? [], disabled: body.disabled ?? [] };
}

/** Installed SKILL.md playbooks: install from GitHub, enable/disable, remove. */
export function SkillsSection() {
  const confirm = useConfirm();
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [repo, setRepo] = useState("");
  const [installing, setInstalling] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [status, setStatus] = useState("");

  useEffect(() => {
    const ctrl = new AbortController();
    fetchSkills(ctrl.signal)
      .then((d) => setLoad({ state: "ready", ...d }))
      .catch((err: unknown) => {
        if (!isAbort(err)) setLoad({ state: "error" });
      });
    return () => ctrl.abort();
  }, []);

  async function refresh() {
    try {
      setLoad({ state: "ready", ...(await fetchSkills()) });
    } catch {
      setStatus("Failed to reload skills");
    }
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
      const res = await fetch("/api/skills", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ repo: r }) });
      const body = await readJson<{ installed?: string; error?: string }>(res);
      if (res.ok) {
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
      const res = await fetch("/api/skills", { method: "DELETE", headers: JSON_HEADERS, body: JSON.stringify({ name }) });
      setStatus(res.ok ? `Removed ${name}` : errorText(await readJson<{ error?: string }>(res), "Remove failed"));
      await refresh();
    } catch {
      setStatus("Remove failed — network error");
    } finally {
      setBusy(null);
    }
  }

  /** PUTs only `disabledSkills` — never the rest of the (possibly unsaved) form. */
  async function toggle(name: string) {
    if (load.state !== "ready") return;
    const wasDisabled = load.disabled.includes(name);
    const next = wasDisabled ? load.disabled.filter((n) => n !== name) : [...load.disabled, name];
    const prev = load.disabled;
    setLoad({ ...load, disabled: next });
    setBusy(name);
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: JSON_HEADERS,
        body: JSON.stringify({ disabledSkills: JSON.stringify(next) }),
      });
      if (res.ok) setStatus(`${name} ${wasDisabled ? "enabled" : "disabled"}`);
      else {
        setLoad((l) => (l.state === "ready" ? { ...l, disabled: prev } : l));
        setStatus(errorText(await readJson<{ error?: string }>(res), "Save failed"));
      }
    } catch {
      setLoad((l) => (l.state === "ready" ? { ...l, disabled: prev } : l));
      setStatus("Save failed — network error");
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card title="Skills">
      <Hint>
        Playbooks the agent can follow, installed from any GitHub repo&apos;s SKILL.md (owner/repo, default branch).
        Disabled skills stay installed but are hidden from the agent.
      </Hint>

      {load.state === "loading" && <p className="mt-5 font-os-mono text-xs text-os-grey-2">LOADING SKILLS…</p>}
      {load.state === "error" && <p className="mt-5 font-os-mono text-xs text-os-grey-2">FAILED TO LOAD SKILLS</p>}
      {load.state === "ready" && load.skills.length === 0 && (
        <p className="mt-5 font-os-mono text-xs text-os-grey-2">NO SKILLS INSTALLED</p>
      )}
      {load.state === "ready" && load.skills.length > 0 && (
        <List>
          {load.skills.map((s) => (
            <li key={s.name} className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-os-bright/[0.08] px-4 py-3 last:border-b-0">
              <div className="min-w-0 flex-1 basis-[160px]">
                <p className="font-os-mono text-[13px] break-all">{s.name}</p>
                {s.description && <p className="mt-0.5 text-[13px] leading-snug break-words text-os-grey-2">{s.description}</p>}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <div className="flex min-h-10 items-center pr-1">
                  <Check
                    label="On"
                    checked={!load.disabled.includes(s.name)}
                    disabled={busy === s.name}
                    onChange={() => void toggle(s.name)}
                  />
                </div>
                <IconPill label={`Remove skill ${s.name}`} onClick={() => void remove(s.name)} disabled={busy === s.name}>
                  <Trash2 aria-hidden className="size-4" />
                </IconPill>
              </div>
            </li>
          ))}
        </List>
      )}

      <form
        className="mt-5 flex flex-col gap-2 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          void install();
        }}
      >
        <TextInput
          value={repo}
          onChange={(e) => setRepo(e.target.value)}
          placeholder="owner/repo"
          aria-label="Skill repository (owner/repo)"
          spellCheck={false}
          className="min-w-0 font-os-mono"
        />
        <Pill type="submit" variant="primary" disabled={installing} className="sm:min-h-[50px]">
          {installing ? "INSTALLING…" : "INSTALL"}
        </Pill>
      </form>
      <Status>{status}</Status>
    </Card>
  );
}
