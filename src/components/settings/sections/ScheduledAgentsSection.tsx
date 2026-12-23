"use client";

import { useEffect, useRef, useState } from "react";
import { Pencil, Play, Trash2, Volume2, X } from "lucide-react";
import { useConfirm } from "@/components/shared/confirm";
import { Field, Hint, IconButton, ListBody, ListRow, SectionCard, Status, SubHeading } from "@/components/shared/kit";
import { Option, SelectMenu } from "@/components/shared/select-menu";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { JSON_HEADERS, errorText, getJson, listOf, readJson, useResource } from "../api";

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

const loadTasks = async (signal?: AbortSignal) =>
  ((await getJson<{ tasks?: ApiTask[] }>("/api/tasks", signal)).tasks ?? []).map(normalize);

/** Task list, its actions and the drafts of the edit / create forms (kept here
 * so switching topics does not lose them). */
export function useScheduledAgents(active: boolean) {
  const confirm = useConfirm();
  const res = useResource(loadTasks, active);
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

  const replace = (task: ApiTask) => res.update((l) => l.map((t) => (t.id === task.id ? normalize(task) : t)));

  async function toggle(t: Task) {
    setBusyId(t.id);
    try {
      const r = await fetch(`/api/tasks/${t.id}`, {
        method: "PATCH",
        headers: JSON_HEADERS,
        body: JSON.stringify({ enabled: !t.enabled }),
      });
      const body = await readJson<TaskBody>(r);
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
      const r = await fetch(`/api/tasks/${t.id}`, { method: "POST" });
      const body = await readJson<TaskBody>(r);
      if (body?.task) replace(body.task);
      setStatus(r.ok ? `“${t.name}” finished — result appears in chat history` : errorText(body, "Run failed"));
    } catch {
      setStatus("Run failed — network error");
    } finally {
      setBusyId(null);
    }
  }

  async function playAudio(t: Task) {
    setStatus("Loading audio…");
    try {
      const r = await fetch(`/api/tasks/${t.id}/audio`);
      if (!r.ok) {
        setStatus("No audio yet — run the agent first");
        return;
      }
      const prev = audioRef.current;
      if (prev) {
        prev.el.pause();
        URL.revokeObjectURL(prev.url);
      }
      const url = URL.createObjectURL(await r.blob());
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
      const r = await fetch(`/api/tasks/${t.id}`, {
        method: "PATCH",
        headers: JSON_HEADERS,
        body: JSON.stringify({ cron: editCron.trim(), prompt: editPrompt }),
      });
      const body = await readJson<TaskBody>(r);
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
      const r = await fetch(`/api/tasks/${t.id}`, { method: "DELETE" });
      if (r.ok) {
        res.update((l) => l.filter((x) => x.id !== t.id));
        if (editingId === t.id) setEditingId(null);
        setStatus(`Deleted “${t.name}”`);
      } else {
        setStatus(errorText(await readJson<{ error?: string }>(r), "Delete failed"));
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
      const r = await fetch("/api/tasks", {
        method: "POST",
        headers: JSON_HEADERS,
        body: JSON.stringify({ name: newName.trim(), kind: newKind, cron: newCron.trim(), prompt: newPrompt }),
      });
      const body = await readJson<TaskBody>(r);
      const created = body?.task;
      if (created) {
        res.update((l) => [...l, normalize(created)]);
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

  return {
    ...res,
    status,
    busyId,
    toggle,
    runNow,
    playAudio,
    remove,
    edit: {
      id: editingId,
      cron: editCron,
      prompt: editPrompt,
      setCron: setEditCron,
      setPrompt: setEditPrompt,
      start: startEdit,
      close: () => setEditingId(null),
      save: saveEdit,
    },
    draft: {
      name: newName,
      kind: newKind,
      cron: newCron,
      prompt: newPrompt,
      setName: setNewName,
      setKind: setNewKind,
      setCron: setNewCron,
      setPrompt: setNewPrompt,
      creating,
      create,
    },
  };
}

type Agents = ReturnType<typeof useScheduledAgents>;

function AgentRow({ t, agents }: { t: Task; agents: Agents }) {
  const { edit } = agents;
  const busy = agents.busyId === t.id;
  const editing = edit.id === t.id;
  return (
    <ListRow className="flex-wrap">
      <div className="grid min-w-0 flex-1 basis-50 gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium break-words">{t.name}</span>
          <Badge variant="secondary">{t.kind}</Badge>
        </div>
        <Hint>
          <code className="font-mono">{t.cron}</code> · last run {t.lastRunAt ? new Date(t.lastRunAt).toLocaleString() : "never"}
        </Hint>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <Switch aria-label={`Enable ${t.name}`} checked={t.enabled} disabled={busy} onCheckedChange={() => void agents.toggle(t)} className="mr-1" />
        {t.hasAudio && (
          <IconButton label={`Play audio for ${t.name}`} onClick={() => void agents.playAudio(t)}>
            <Volume2 aria-hidden />
          </IconButton>
        )}
        <IconButton label={`Run ${t.name} now`} onClick={() => void agents.runNow(t)} disabled={busy}>
          <Play aria-hidden />
        </IconButton>
        <IconButton
          label={editing ? `Close editor for ${t.name}` : `Edit ${t.name}`}
          onClick={() => (editing ? edit.close() : edit.start(t))}
          aria-expanded={editing}
        >
          {editing ? <X aria-hidden /> : <Pencil aria-hidden />}
        </IconButton>
        <IconButton label={`Delete ${t.name}`} onClick={() => void agents.remove(t)} disabled={busy}>
          <Trash2 aria-hidden />
        </IconButton>
      </div>
      {editing && (
        <div className="grid basis-full gap-4 py-2">
          <Field label="Cron (5 fields, UTC)">
            {(id) => <Input id={id} value={edit.cron} onChange={(e) => edit.setCron(e.target.value)} autoComplete="off" spellCheck={false} />}
          </Field>
          <Field label="Extra instructions">
            {(id) => <Textarea id={id} value={edit.prompt} onChange={(e) => edit.setPrompt(e.target.value)} rows={3} />}
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => void edit.save(t)} disabled={busy}>
              {busy ? "Saving…" : "Save changes"}
            </Button>
            <Button variant="ghost" onClick={edit.close}>
              Cancel
            </Button>
          </div>
        </div>
      )}
    </ListRow>
  );
}

/** Scheduled agents: list, enable/disable, run now, play audio, edit, create, delete. */
export function ScheduledAgentsSection({ agents, className }: { agents: Agents; className?: string }) {
  const { draft } = agents;
  return (
    <SectionCard
      title="Scheduled agents"
      description="Run on a 5-field cron schedule (UTC) and post their report to chat history. “digest” composes a full briefing; “monitor” only reports changes against your memories."
      className={className}
    >
      <ListBody state={listOf(agents.state, (d) => d)} loading={agents.loading} retry={agents.retry} noun="scheduled agents" empty="No scheduled agents yet.">
        {(items) => items.map((t) => <AgentRow key={t.id} t={t} agents={agents} />)}
      </ListBody>

      <Separator />
      <SubHeading>New agent</SubHeading>
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_8rem_10rem]">
        <Field label="Name">
          {(id) => <Input id={id} value={draft.name} onChange={(e) => draft.setName(e.target.value)} placeholder="e.g. Evening digest" autoComplete="off" />}
        </Field>
        <Field label="Kind">
          {(id) => (
            <SelectMenu id={id} value={draft.kind} onChange={(v) => draft.setKind(v === "monitor" ? "monitor" : "digest")} className="w-full">
              <Option value="digest">digest</Option>
              <Option value="monitor">monitor</Option>
            </SelectMenu>
          )}
        </Field>
        <Field label="Cron (UTC)">
          {(id) => (
            <Input id={id} value={draft.cron} onChange={(e) => draft.setCron(e.target.value)} placeholder={DEFAULT_CRON} autoComplete="off" spellCheck={false} />
          )}
        </Field>
      </div>
      <Field label="Extra instructions (optional)">
        {(id) => <Textarea id={id} value={draft.prompt} onChange={(e) => draft.setPrompt(e.target.value)} rows={2} />}
      </Field>
      <Button onClick={() => void draft.create()} disabled={draft.creating} className="self-start">
        {draft.creating ? "Creating…" : "Create agent"}
      </Button>
      <Status>{agents.status}</Status>
    </SectionCard>
  );
}
