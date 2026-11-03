"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { VOICE_OPTIONS } from "@/lib/voices";

type SettingsShape = {
  baseUrl: string;
  apiKey: string;
  model: string;
  visionCapable: boolean;
  toolCapable: boolean;
  codeExecution: boolean;
  ttsVoice: string;
  sttApiKey: string;
  rssFeeds: string[];
};

type ScheduledTaskShape = {
  id: number;
  name: string;
  kind: "digest" | "monitor";
  cron: string;
  prompt: string;
  enabled: boolean;
  lastRunAt: string | null;
  lastResult: string;
};

export default function SettingsPage() {
  const [s, setS] = useState<SettingsShape | null>(null);
  const [models, setModels] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [gmailStatus, setGmailStatus] = useState<"loading" | "connected" | "disconnected" | "error" | "unconfigured">("loading");
  const [tasks, setTasks] = useState<ScheduledTaskShape[]>([]);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editCron, setEditCron] = useState("");
  const [editPrompt, setEditPrompt] = useState("");
  const [newName, setNewName] = useState("");
  const [newKind, setNewKind] = useState<"digest" | "monitor">("digest");
  const [newCron, setNewCron] = useState("0 13 * * *");
  const [newPrompt, setNewPrompt] = useState("");
  const [taskMessage, setTaskMessage] = useState("");

  useEffect(() => {
    fetch("/api/settings")
      .then((r) => (r.ok ? r.json() : null))
      .then(setS)
      .catch(() => setMessage("Failed to load settings"));
    fetch("/api/tasks")
      .then(async (r) => (await r.json().catch(() => null)) as { tasks?: ScheduledTaskShape[] } | null)
      .then((body) => setTasks(body?.tasks ?? []))
      .catch(() => setTaskMessage("Failed to load scheduled agents"));
    fetch("/api/gmail/auth")
      .then(async (r) => {
        if (!r.ok) {
          const body = (await r.json().catch(() => null)) as { error?: string } | null;
          return body?.error?.includes("not configured") ? "unconfigured" : "error";
        }
        const body = (await r.json()) as { connected: boolean };
        return body.connected ? "connected" : "disconnected";
      })
      .catch(() => "error")
      .then((v) => setGmailStatus(v as typeof gmailStatus));
  }, []);

  function patch(p: Partial<SettingsShape>) {
    setS((prev) => (prev ? { ...prev, ...p } : prev));
  }

  async function fetchModels() {
    if (!s?.baseUrl || !s?.apiKey) {
      setMessage("Enter base URL and API key first");
      return;
    }
    setMessage("Fetching models…");
    const res = await fetch(
      `/api/models?baseUrl=${encodeURIComponent(s.baseUrl)}&apiKey=${encodeURIComponent(s.apiKey)}`,
    );
    const body = (await res.json().catch(() => null)) as { models?: string[]; error?: string } | null;
    if (body?.models) {
      setModels(body.models);
      setMessage(`Found ${body.models.length} models`);
    } else {
      setModels([]);
      setMessage(body?.error ?? "Failed to list models — you can type the model ID manually");
    }
  }

  async function save() {
    if (!s) return;
    setSaving(true);
    setMessage("");
    const res = await fetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(s),
    });
    setSaving(false);
    setMessage(res.ok ? "Saved ✓" : "Save failed");
  }

  async function connectGmail() {
    const res = await fetch("/api/gmail/auth");
    const body = (await res.json().catch(() => null)) as { authUrl?: string; error?: string } | null;
    if (body?.authUrl) window.location.href = body.authUrl;
    else setMessage(body?.error ?? "Gmail connection failed");
  }

  function replaceTask(task: ScheduledTaskShape) {
    setTasks((prev) => prev.map((t) => (t.id === task.id ? task : t)));
  }

  async function toggleTask(t: ScheduledTaskShape) {
    const res = await fetch(`/api/tasks/${t.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: !t.enabled }),
    });
    const body = (await res.json().catch(() => null)) as { task?: ScheduledTaskShape } | null;
    if (body?.task) replaceTask(body.task);
    else setTaskMessage(res.ok ? "Updated" : "Toggle failed");
  }

  async function runTaskNow(t: ScheduledTaskShape) {
    setTaskMessage(`Running “${t.name}”…`);
    const res = await fetch(`/api/tasks/${t.id}`, { method: "POST" });
    const body = (await res.json().catch(() => null)) as { task?: ScheduledTaskShape; error?: string } | null;
    if (body?.task) replaceTask(body.task);
    setTaskMessage(res.ok ? `“${t.name}” finished — result appears in chat history` : (body?.error ?? "Run failed"));
  }

  function startEdit(t: ScheduledTaskShape) {
    setEditingId(t.id);
    setEditCron(t.cron);
    setEditPrompt(t.prompt);
  }

  async function saveTaskEdit(t: ScheduledTaskShape) {
    const res = await fetch(`/api/tasks/${t.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cron: editCron, prompt: editPrompt }),
    });
    const body = (await res.json().catch(() => null)) as { task?: ScheduledTaskShape; error?: string } | null;
    if (body?.task) replaceTask(body.task);
    setEditingId(null);
    setTaskMessage(body?.task ? `Saved “${t.name}”` : (body?.error ?? "Save failed"));
  }

  async function createTask() {
    if (!newName.trim()) {
      setTaskMessage("Give the agent a name first");
      return;
    }
    const res = await fetch("/api/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: newName, kind: newKind, cron: newCron, prompt: newPrompt }),
    });
    const body = (await res.json().catch(() => null)) as { task?: ScheduledTaskShape; error?: string } | null;
    const created = body?.task;
    if (created) {
      setTasks((prev) => [...prev, created]);
      setNewName("");
      setNewCron("0 13 * * *");
      setNewPrompt("");
      setTaskMessage(`Created “${created.name}”`);
    } else {
      setTaskMessage(body?.error ?? "Create failed");
    }
  }

  if (!s) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-muted">
        Loading settings…
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-2xl space-y-6 px-4 py-8">
      <div className="flex items-center justify-between">
        <h1 className="text-heading text-foreground">Settings</h1>
        <Link href="/" className="text-sm text-muted hover:text-foreground">
          ← Back to chat
        </Link>
      </div>

      <section className="space-y-4 rounded-2xl border border-border bg-surface p-6">
        <h2 className="text-sm font-medium text-foreground">AI provider (any OpenAI-compatible API)</h2>
        <label className="block text-xs text-muted">
          Base URL
          <input
            value={s.baseUrl}
            onChange={(e) => patch({ baseUrl: e.target.value })}
            placeholder="https://api.openai.com/v1  ·  https://openrouter.ai/api/v1  ·  http://localhost:11434/v1"
            className="mt-1 w-full rounded-xl border border-border bg-input px-3 py-2 text-sm outline-none focus:border-foreground"
          />
        </label>
        <label className="block text-xs text-muted">
          API key
          <input
            type="password"
            value={s.apiKey}
            onChange={(e) => patch({ apiKey: e.target.value })}
            placeholder="sk-…"
            className="mt-1 w-full rounded-xl border border-border bg-input px-3 py-2 text-sm outline-none focus:border-foreground"
          />
        </label>
        <div className="flex items-center gap-2">
          <button
            onClick={fetchModels}
            className="rounded-full border border-border px-3 py-1.5 text-xs hover:bg-surface-hover"
          >
            Fetch /models
          </button>
          {s.model && <span className="text-xs text-accent">Current: {s.model}</span>}
        </div>
        {models.length > 0 ? (
          <label className="block text-xs text-muted">
            Model
            <select
              value={s.model}
              onChange={(e) => patch({ model: e.target.value })}
              className="mt-1 w-full rounded-xl border border-border bg-input px-3 py-2 text-sm outline-none focus:border-foreground"
            >
              <option value="">— select a model —</option>
              {models.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <label className="block text-xs text-muted">
            Model ID (manual)
            <input
              value={s.model}
              onChange={(e) => patch({ model: e.target.value })}
              placeholder="gpt-4o-mini"
              className="mt-1 w-full rounded-xl border border-border bg-input px-3 py-2 text-sm outline-none focus:border-foreground"
            />
          </label>
        )}
        <div className="flex gap-6 pt-1">
          <label className="flex items-center gap-2 text-xs text-foreground">
            <input
              type="checkbox"
              checked={s.visionCapable}
              onChange={(e) => patch({ visionCapable: e.target.checked })}
            />
            Model can see images
          </label>
          <label className="flex items-center gap-2 text-xs text-foreground">
            <input
              type="checkbox"
              checked={s.toolCapable}
              onChange={(e) => patch({ toolCapable: e.target.checked })}
            />
            Model supports tools
          </label>
          <label className="flex items-center gap-2 text-xs text-foreground">
            <input
              type="checkbox"
              checked={s.codeExecution}
              onChange={(e) => patch({ codeExecution: e.target.checked })}
            />
            Allow code execution
          </label>
        </div>
      </section>

      <section className="space-y-4 rounded-2xl border border-border bg-surface p-6">
        <h2 className="text-sm font-medium text-foreground">Voice</h2>
        <label className="block text-xs text-muted">
          TTS voice (Edge neural voices, free)
          <select
            value={s.ttsVoice}
            onChange={(e) => patch({ ttsVoice: e.target.value })}
            className="mt-1 w-full rounded-xl border border-border bg-input px-3 py-2 text-sm outline-none focus:border-foreground"
          >
            {VOICE_OPTIONS.map((v) => (
              <option key={v.value} value={v.value}>
                {v.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-xs text-muted">
          Speech-to-text API key (Groq — free at console.groq.com; enables instant
          voice transcription in browsers where native speech is blocked)
          <input
            type="password"
            value={s.sttApiKey}
            onChange={(e) => patch({ sttApiKey: e.target.value })}
            placeholder="gsk_..."
            className="mt-1 w-full rounded-xl border border-border bg-input px-3 py-2 text-sm outline-none focus:border-foreground"
          />
        </label>
      </section>

      <section className="space-y-4 rounded-2xl border border-border bg-surface p-6">
        <h2 className="text-sm font-medium text-foreground">News feeds (RSS, one per line)</h2>
        <textarea
          value={s.rssFeeds.join("\n")}
          onChange={(e) => patch({ rssFeeds: e.target.value.split("\n") })}
          rows={5}
          className="w-full rounded-xl border border-border bg-input px-3 py-2 font-mono text-xs outline-none focus:border-foreground"
        />
      </section>

      <section className="space-y-3 rounded-2xl border border-border bg-surface p-6">
        <h2 className="text-sm font-medium text-foreground">Gmail</h2>
        <p className="text-xs text-muted">
          {gmailStatus === "connected" && "Connected ✓ — JARVIS can read your inbox and create drafts."}
          {gmailStatus === "disconnected" && "Not connected yet."}
          {gmailStatus === "unconfigured" &&
            "Requires GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET in .env.local (see README)."}
          {gmailStatus === "loading" && "Checking…"}
          {gmailStatus === "error" && "Status unknown — check server logs."}
        </p>
        {gmailStatus !== "connected" && gmailStatus !== "unconfigured" && (
          <button
            onClick={connectGmail}
            className="rounded-full bg-accent px-4 py-2 text-xs font-medium text-white hover:bg-accent-hover"
          >
            Connect Gmail
          </button>
        )}
      </section>

      <section className="space-y-4 rounded-2xl border border-border bg-surface p-6">
        <h2 className="text-sm font-medium text-foreground">Scheduled agents</h2>
        <p className="text-xs text-muted">
          Run on a 5-field cron schedule (UTC) and post their report to chat history.
          “digest” composes a full briefing; “monitor” only reports changes against your memories.
        </p>
        {tasks.length === 0 && <p className="text-xs text-muted">No scheduled agents yet.</p>}
        <div className="space-y-3">
          {tasks.map((t) => (
            <div key={t.id} className="space-y-2 rounded-xl border border-border px-3 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate text-sm text-foreground">
                    {t.name} <span className="text-xs text-muted">· {t.kind}</span>
                  </div>
                  <div className="text-xs text-muted">
                    <span className="font-mono">{t.cron}</span> · last run{" "}
                    {t.lastRunAt ? new Date(t.lastRunAt).toLocaleString() : "never"}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <label className="flex items-center gap-1 text-xs text-foreground">
                    <input
                      type="checkbox"
                      checked={t.enabled}
                      onChange={() => toggleTask(t)}
                    />
                    on
                  </label>
                  <button
                    onClick={() => runTaskNow(t)}
                    className="rounded-full border border-border px-3 py-1.5 text-xs hover:bg-surface-hover"
                  >
                    Run now
                  </button>
                  <button
                    onClick={() => (editingId === t.id ? setEditingId(null) : startEdit(t))}
                    className="rounded-full border border-border px-3 py-1.5 text-xs hover:bg-surface-hover"
                  >
                    {editingId === t.id ? "Close" : "Edit"}
                  </button>
                </div>
              </div>
              {editingId === t.id && (
                <div className="space-y-2 border-t border-border pt-2">
                  <label className="block text-xs text-muted">
                    Cron (5 fields, UTC)
                    <input
                      value={editCron}
                      onChange={(e) => setEditCron(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-border bg-input px-3 py-2 font-mono text-xs outline-none focus:border-foreground"
                    />
                  </label>
                  <label className="block text-xs text-muted">
                    Extra instructions
                    <textarea
                      value={editPrompt}
                      onChange={(e) => setEditPrompt(e.target.value)}
                      rows={2}
                      className="mt-1 w-full rounded-xl border border-border bg-input px-3 py-2 text-xs outline-none focus:border-foreground"
                    />
                  </label>
                  <button
                    onClick={() => saveTaskEdit(t)}
                    className="rounded-full bg-accent px-4 py-1.5 text-xs font-medium text-white hover:bg-accent-hover"
                  >
                    Save changes
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
        <div className="space-y-2 border-t border-border pt-4">
          <div className="text-xs font-medium text-muted">New agent</div>
          <div className="flex flex-wrap gap-2">
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Name (e.g. Evening digest)"
              className="w-full min-w-40 flex-1 rounded-xl border border-border bg-input px-3 py-2 text-sm outline-none focus:border-foreground"
            />
            <select
              value={newKind}
              onChange={(e) => setNewKind(e.target.value === "monitor" ? "monitor" : "digest")}
              className="rounded-xl border border-border bg-input px-3 py-2 text-sm outline-none focus:border-foreground"
            >
              <option value="digest">digest</option>
              <option value="monitor">monitor</option>
            </select>
            <input
              value={newCron}
              onChange={(e) => setNewCron(e.target.value)}
              placeholder="0 13 * * *"
              className="w-full rounded-xl border border-border bg-input px-3 py-2 font-mono text-xs outline-none focus:border-foreground sm:w-36"
            />
          </div>
          <textarea
            value={newPrompt}
            onChange={(e) => setNewPrompt(e.target.value)}
            rows={2}
            placeholder="Extra instructions (optional)"
            className="w-full rounded-xl border border-border bg-input px-3 py-2 text-xs outline-none focus:border-foreground"
          />
          <button
            onClick={createTask}
            className="rounded-full border border-border px-3 py-1.5 text-xs hover:bg-surface-hover"
          >
            Create agent
          </button>
        </div>
        {taskMessage && <p className="text-xs text-muted">{taskMessage}</p>}
      </section>

      <div className="flex items-center gap-3 pb-2">
        <button
          onClick={save}
          disabled={saving}
          className="rounded-full bg-accent px-6 py-2.5 text-sm font-medium text-white hover:bg-accent-hover disabled:opacity-50"
        >
          {saving ? "Saving…" : "Save settings"}
        </button>
        {message && <span className="text-xs text-muted">{message}</span>}
      </div>
    </div>
  );
}
