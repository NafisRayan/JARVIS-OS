"use client";

import { useEffect, useRef, useState } from "react";
import { Pencil, Play, Trash2, Volume2, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { useConfirm } from "@/components/chat/parity/ui";
import { Card, Check, Field, Hint, IconPill, List, Pill, Select, Status, SubLabel, TextArea, TextInput } from "../fields";
import { JSON_HEADERS, errorText, isAbort, readJson } from "./api";

type Kind = "digest" | "monitor";

type Task = {
  id: number;
  name: string;
  kind: Kind;
  cron: string;
  prompt: string;
  enabled: boolean;
  lastRunAt: string | null;
  lastResult: string;
  hasAudio: boolean;
};

/** Listing rows carry `hasAudio`; PATCH/POST rows carry the raw `lastAudio` blob. */
type ApiTask = Omit<Task, "hasAudio"> & { hasAudio?: boolean; lastAudio?: string | null };
type TaskBody = { task?: ApiTask; error?: string };

function normalize({ lastAudio, hasAudio, ...t }: ApiTask): Task {
  return { ...t, hasAudio: hasAudio ?? Boolean(lastAudio) };
}

const DEFAULT_CRON = "0 13 * * *";

type Load = { state: "loading" | "error" } | { state: "ready"; tasks: Task[] };

/** Scheduled agents: list, enable/disable, run now, play audio, edit, create, delete. */
export function ScheduledAgentsSection() {
  const confirm = useConfirm();
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [status, setStatus] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editCron, setEditCron] = useState("");
  const [editPrompt, setEditPrompt] = useState("");
  const [newName, setNewName] = useState("");
  const [newKind, setNewKind] = useState<Kind>("digest");
  const [newCron, setNewCron] = useState(DEFAULT_CRON);
  const [newPrompt, setNewPrompt] = useState("");
  const [creating, setCreating] = useState(false);
  const audioRef = useRef<{ el: HTMLAudioElement; url: string } | null>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    fetch("/api/tasks", { signal: ctrl.signal })
      .then(async (res) => {
        const body = await readJson<{ tasks?: ApiTask[] }>(res);
        if (!res.ok || !body) throw new Error(String(res.status));
        setLoad({ state: "ready", tasks: (body.tasks ?? []).map(normalize) });
      })
      .catch((err: unknown) => {
        if (!isAbort(err)) setLoad({ state: "error" });
      });
    return () => ctrl.abort();
  }, []);

  // Stop playback and release the blob URL on unmount.
  useEffect(
    () => () => {
      const a = audioRef.current;
      if (a) {
        a.el.pause();
        URL.revokeObjectURL(a.url);
      }
    },
    [],
  );

  const tasks = load.state === "ready" ? load.tasks : [];
  const replace = (task: ApiTask) =>
    setLoad((l) => (l.state === "ready" ? { state: "ready", tasks: l.tasks.map((t) => (t.id === task.id ? normalize(task) : t)) } : l));

  async function toggle(t: Task) {
    setBusyId(t.id);
    try {
      const res = await fetch(`/api/tasks/${t.id}`, {
        method: "PATCH",
        headers: JSON_HEADERS,
        body: JSON.stringify({ enabled: !t.enabled }),
      });
      const body = await readJson<TaskBody>(res);
      if (body?.task) {
        replace(body.task);
        setStatus(`“${t.name}” ${body.task.enabled ? "enabled" : "disabled"}`);
      } else setStatus(errorText(body, "Toggle failed"));
    } catch {
      setStatus("Toggle failed — network error");
    } finally {
      setBusyId(null);
    }
  }

  async function runNow(t: Task) {
    setBusyId(t.id);
    setStatus(`Running “${t.name}”…`);
    try {
      const res = await fetch(`/api/tasks/${t.id}`, { method: "POST" });
      const body = await readJson<TaskBody>(res);
      if (body?.task) replace(body.task);
      setStatus(res.ok ? `“${t.name}” finished — result appears in chat history` : errorText(body, "Run failed"));
    } catch {
      setStatus("Run failed — network error");
    } finally {
      setBusyId(null);
    }
  }

  async function playAudio(t: Task) {
    setStatus("Loading audio…");
    try {
      const res = await fetch(`/api/tasks/${t.id}/audio`);
      if (!res.ok) {
        setStatus("No audio yet — run the agent first");
        return;
      }
      const prev = audioRef.current;
      if (prev) {
        prev.el.pause();
        URL.revokeObjectURL(prev.url);
      }
      const url = URL.createObjectURL(await res.blob());
      const el = new Audio(url);
      audioRef.current = { el, url };
      el.onended = () => {
        URL.revokeObjectURL(url);
        if (audioRef.current?.url === url) audioRef.current = null;
      };
      setStatus(`Playing “${t.name}”`);
      await el.play();
    } catch {
      setStatus("Audio playback failed");
    }
  }

  function startEdit(t: Task) {
    setEditingId(t.id);
    setEditCron(t.cron);
    setEditPrompt(t.prompt);
  }

  async function saveEdit(t: Task) {
    setBusyId(t.id);
    try {
      const res = await fetch(`/api/tasks/${t.id}`, {
        method: "PATCH",
        headers: JSON_HEADERS,
        body: JSON.stringify({ cron: editCron.trim(), prompt: editPrompt }),
      });
      const body = await readJson<TaskBody>(res);
      if (body?.task) {
        replace(body.task);
        setEditingId(null);
        setStatus(`Saved “${t.name}”`);
      } else setStatus(errorText(body, "Save failed"));
    } catch {
      setStatus("Save failed — network error");
    } finally {
      setBusyId(null);
    }
  }

  async function remove(t: Task) {
    if (!(await confirm({ title: "Delete scheduled agent?", body: `“${t.name}” and its schedule will be removed.`, confirmLabel: "Delete", danger: true }))) return;
    setBusyId(t.id);
    try {
      const res = await fetch(`/api/tasks/${t.id}`, { method: "DELETE" });
      if (res.ok) {
        setLoad((l) => (l.state === "ready" ? { state: "ready", tasks: l.tasks.filter((x) => x.id !== t.id) } : l));
        if (editingId === t.id) setEditingId(null);
        setStatus(`Deleted “${t.name}”`);
      } else {
        setStatus(errorText(await readJson<{ error?: string }>(res), "Delete failed"));
      }
    } catch {
      setStatus("Delete failed — network error");
    } finally {
      setBusyId(null);
    }
  }

  async function create() {
    if (!newName.trim()) {
      setStatus("Give the agent a name first");
      return;
    }
    setCreating(true);
    try {
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: JSON_HEADERS,
        body: JSON.stringify({ name: newName.trim(), kind: newKind, cron: newCron.trim(), prompt: newPrompt }),
      });
      const body = await readJson<TaskBody>(res);
      const created = body?.task;
      if (created) {
        setLoad((l) => (l.state === "ready" ? { state: "ready", tasks: [...l.tasks, normalize(created)] } : l));
        setNewName("");
        setNewCron(DEFAULT_CRON);
        setNewPrompt("");
        setStatus(`Created “${created.name}”`);
      } else setStatus(errorText(body, "Create failed"));
    } catch {
      setStatus("Create failed — network error");
    } finally {
      setCreating(false);
    }
  }

  return (
    <Card title="Scheduled agents" className="lg:col-span-2">
      <Hint>
        Run on a 5-field cron schedule (UTC) and post their report to chat history. “digest” composes a full briefing;
        “monitor” only reports changes against your memories.
      </Hint>

      {load.state === "loading" && <p className="mt-5 font-os-mono text-xs text-os-grey-2">LOADING AGENTS…</p>}
      {load.state === "error" && <p className="mt-5 font-os-mono text-xs text-os-grey-2">FAILED TO LOAD SCHEDULED AGENTS</p>}
      {load.state === "ready" && tasks.length === 0 && (
        <p className="mt-5 font-os-mono text-xs text-os-grey-2">NO SCHEDULED AGENTS YET</p>
      )}

      {tasks.length > 0 && (
        <List className="max-h-[520px]">
          {tasks.map((t) => {
            const busy = busyId === t.id;
            const editing = editingId === t.id;
            return (
              <li key={t.id} className="border-b border-os-bright/[0.08] px-4 py-3.5 last:border-b-0">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
                  <div className="min-w-0 flex-1 basis-[200px]">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                      <span className="text-[16px] font-medium break-words">{t.name}</span>
                      <span className="rounded-full bg-os-tag px-2.5 pt-0.5 pb-[3px] font-os-mono text-[10px] tracking-[0.05em] text-os-soft">
                        {t.kind.toUpperCase()}
                      </span>
                    </div>
                    <p className="mt-1 font-os-mono text-[11px] tracking-[0.04em] break-all text-os-grey-2">
                      {t.cron} · LAST RUN {t.lastRunAt ? new Date(t.lastRunAt).toLocaleString() : "NEVER"}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <div className="flex min-h-10 items-center pr-1">
                      <Check label="On" checked={t.enabled} disabled={busy} onChange={() => void toggle(t)} />
                    </div>
                    {t.hasAudio && (
                      <IconPill label={`Play audio for ${t.name}`} onClick={() => void playAudio(t)}>
                        <Volume2 aria-hidden className="size-4" />
                      </IconPill>
                    )}
                    <IconPill label={`Run ${t.name} now`} onClick={() => void runNow(t)} disabled={busy}>
                      <Play aria-hidden className="size-4" />
                    </IconPill>
                    <IconPill
                      label={editing ? `Close editor for ${t.name}` : `Edit ${t.name}`}
                      onClick={() => (editing ? setEditingId(null) : startEdit(t))}
                      aria-expanded={editing}
                      className={cn(editing && "border-os-bright text-os-bright")}
                    >
                      {editing ? <X aria-hidden className="size-4" /> : <Pencil aria-hidden className="size-4" />}
                    </IconPill>
                    <IconPill label={`Delete ${t.name}`} onClick={() => void remove(t)} disabled={busy}>
                      <Trash2 aria-hidden className="size-4" />
                    </IconPill>
                  </div>
                </div>
                {editing && (
                  <div className="mt-4 border-t border-os-bright/[0.08] pt-4">
                    <Field label="Cron (5 fields, UTC)">
                      <TextInput value={editCron} onChange={(e) => setEditCron(e.target.value)} className="font-os-mono" spellCheck={false} />
                    </Field>
                    <Field label="Extra instructions">
                      <TextArea value={editPrompt} onChange={(e) => setEditPrompt(e.target.value)} rows={3} />
                    </Field>
                    <div className="mt-4 flex flex-wrap gap-2">
                      <Pill variant="primary" onClick={() => void saveEdit(t)} disabled={busy}>
                        {busy ? "SAVING…" : "SAVE CHANGES"}
                      </Pill>
                      <Pill onClick={() => setEditingId(null)}>CANCEL</Pill>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </List>
      )}

      <div className="mt-6 border-t border-os-hairline pt-1">
        <SubLabel>NEW AGENT</SubLabel>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_140px_160px]">
          <TextInput value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Name (e.g. Evening digest)" aria-label="Agent name" />
          <Select value={newKind} onChange={(e) => setNewKind(e.target.value === "monitor" ? "monitor" : "digest")} aria-label="Agent kind">
            <option value="digest">digest</option>
            <option value="monitor">monitor</option>
          </Select>
          <TextInput
            value={newCron}
            onChange={(e) => setNewCron(e.target.value)}
            placeholder={DEFAULT_CRON}
            aria-label="Cron schedule (UTC)"
            spellCheck={false}
            className="font-os-mono"
          />
        </div>
        <TextArea
          value={newPrompt}
          onChange={(e) => setNewPrompt(e.target.value)}
          rows={2}
          placeholder="Extra instructions (optional)"
          aria-label="Extra instructions"
          className="mt-3"
        />
        <div className="mt-4 flex flex-wrap gap-2">
          <Pill variant="primary" onClick={() => void create()} disabled={creating}>
            {creating ? "CREATING…" : "CREATE AGENT"}
          </Pill>
        </div>
      </div>
      <Status>{status}</Status>
    </Card>
  );
}
