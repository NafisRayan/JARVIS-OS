"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { VOICE_OPTIONS, DEFAULT_VOICE } from "@/lib/voices";

type SettingsShape = {
  baseUrl: string;
  apiKey: string;
  model: string;
  visionCapable: boolean;
  toolCapable: boolean;
  codeExecution: boolean;
  ttsVoice: string;
  sttApiKey: string;
  location: string;
  embeddingsModel: string;
  imageMode: "programmatic" | "model";
  imageModel: string;
  videoModel: string;
  hookSecret: string;
  disabledSkills: string;
  rssFeeds: string[];
  /** Keys are write-only: GET returns "" plus these flags. */
  apiKeySet: boolean;
  sttApiKeySet: boolean;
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
  hasAudio?: boolean;
};

type SkillShape = { name: string; description: string };
type DocShape = { id: number; name: string; size: number; chunkCount?: number };
type UsageShape = {
  totals?: { requests?: number; promptTokens?: number; completionTokens?: number };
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
  const [skills, setSkills] = useState<SkillShape[]>([]);
  const [disabledSkills, setDisabledSkills] = useState<string[]>([]);
  const [skillRepo, setSkillRepo] = useState("");
  const [skillMessage, setSkillMessage] = useState("");
  const [docs, setDocs] = useState<DocShape[]>([]);
  const [docMessage, setDocMessage] = useState("");
  const [pushPublicKey, setPushPublicKey] = useState("");
  const [pushMessage, setPushMessage] = useState("");
  const [usage, setUsage] = useState<UsageShape | null>(null);
  const [telegramConfigured, setTelegramConfigured] = useState(false);
  const [backupMessage, setBackupMessage] = useState("");

  useEffect(() => {
    fetch("/api/settings")
      .then((r) => (r.ok ? r.json() : null))
      .then((body: (SettingsShape & { telegramConfigured?: boolean }) | null) => {
        setS(body);
        setTelegramConfigured(!!body?.telegramConfigured);
      })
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
    fetch("/api/skills")
      .then(async (r) => (await r.json().catch(() => null)) as { skills?: SkillShape[]; disabled?: string[] } | null)
      .then((body) => {
        setSkills(body?.skills ?? []);
        setDisabledSkills(body?.disabled ?? []);
      })
      .catch(() => setSkillMessage("Failed to load skills"));
    fetch("/api/documents")
      .then(async (r) => (await r.json().catch(() => null)) as { documents?: DocShape[] } | null)
      .then((body) => setDocs(body?.documents ?? []))
      .catch(() => setDocMessage("Failed to load documents"));
    fetch("/api/usage")
      .then(async (r) => (await r.json().catch(() => null)) as UsageShape | null)
      .then(setUsage)
      .catch(() => {});
    fetch("/api/push")
      .then(async (r) => (await r.json().catch(() => null)) as { publicKey?: string } | null)
      .then((body) => setPushPublicKey(body?.publicKey ?? ""))
      .catch(() => {});
  }, []);

  function patch(p: Partial<SettingsShape>) {
    setS((prev) => (prev ? { ...prev, ...p } : prev));
  }

  async function fetchModels() {
    if (!s?.baseUrl || (!s.apiKey && !s.apiKeySet)) {
      setMessage("Enter base URL and API key first");
      return;
    }
    setMessage("Fetching models…");
    const res = await fetch("/api/models", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ baseUrl: s.baseUrl, apiKey: s.apiKey }),
    });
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

  async function refreshSkills() {
    const body = (await fetch("/api/skills").then(async (r) => (await r.json().catch(() => null)) as { skills?: SkillShape[]; disabled?: string[] } | null).catch(() => null));
    setSkills(body?.skills ?? []);
    setDisabledSkills(body?.disabled ?? []);
  }

  async function installSkill() {
    const repo = skillRepo.trim();
    if (!repo || !repo.includes("/")) {
      setSkillMessage("Enter a repo as owner/repo");
      return;
    }
    setSkillMessage("Installing…");
    const res = await fetch("/api/skills", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ repo }),
    });
    const body = (await res.json().catch(() => null)) as { installed?: string; error?: string } | null;
    setSkillMessage(res.ok ? `Installed skill: ${body?.installed}` : body?.error ?? "Install failed");
    if (res.ok) {
      setSkillRepo("");
      await refreshSkills();
    }
  }

  async function deleteSkill(name: string) {
    const res = await fetch("/api/skills", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    setSkillMessage(res.ok ? `Removed ${name}` : "Remove failed");
    await refreshSkills();
  }

  async function toggleSkillDisabled(name: string) {
    if (!s) return;
    const next = disabledSkills.includes(name)
      ? disabledSkills.filter((n) => n !== name)
      : [...disabledSkills, name];
    setDisabledSkills(next);
    patch({ disabledSkills: JSON.stringify(next) });
    const res = await fetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...s, disabledSkills: JSON.stringify(next) }),
    });
    setSkillMessage(res.ok ? (disabledSkills.includes(name) ? `${name} enabled` : `${name} disabled`) : "Save failed");
  }

  async function refreshDocs() {
    const body = (await fetch("/api/documents").then(async (r) => (await r.json().catch(() => null)) as { documents?: DocShape[] } | null).catch(() => null));
    setDocs(body?.documents ?? []);
  }

  async function uploadDoc(file: File) {
    if (file.size > 400_000) {
      setDocMessage("File too large (400 KB limit for text documents)");
      return;
    }
    setDocMessage(`Indexing ${file.name}…`);
    try {
      const text = await file.text();
      const res = await fetch("/api/documents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: file.name, mime: file.type || "text/plain", text }),
      });
      const body = (await res.json().catch(() => null)) as { chunks?: number; error?: string } | null;
      setDocMessage(res.ok ? `Indexed ${file.name} (${body?.chunks} chunks)` : body?.error ?? "Upload failed");
      if (res.ok) await refreshDocs();
    } catch (err) {
      setDocMessage(`Could not read or upload ${file.name}: ${err instanceof Error ? err.message : "unknown error"}`);
    }
  }

  async function deleteDoc(id: number) {
    const res = await fetch(`/api/documents?id=${id}`, { method: "DELETE" });
    setDocMessage(res.ok ? "Deleted" : "Delete failed");
    await refreshDocs();
  }

  function urlBase64ToUint8Array(base64: string) {
    const padding = "=".repeat((4 - (base64.length % 4)) % 4);
    const b64 = (base64 + padding).replace(/-/g, "+").replace(/_/g, "/");
    const raw = atob(b64);
    return Uint8Array.from(raw, (c) => c.charCodeAt(0));
  }

  async function enablePush() {
    try {
      if (!("Notification" in window)) {
        setPushMessage("This browser does not support notifications");
        return;
      }
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setPushMessage("Notification permission denied");
        return;
      }
      if (!pushPublicKey) {
        setPushMessage("Push not configured on the server yet");
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(pushPublicKey),
      });
      const json = sub.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
      const res = await fetch("/api/push", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          endpoint: json.endpoint,
          keys: { p256dh: json.keys?.p256dh, auth: json.keys?.auth },
        }),
      });
      setPushMessage(res.ok ? "Push enabled on this device ✓" : "Subscribe failed");
    } catch {
      setPushMessage("Push requires the installed app/service worker (production build)");
    }
  }

  async function testPush() {
    const res = await fetch("/api/push/test", { method: "POST" });
    const body = (await res.json().catch(() => null)) as { sent?: number } | null;
    setPushMessage(res.ok ? `Sent to ${body?.sent ?? 0} device(s)` : "Test failed");
  }

  async function playBriefing(t: ScheduledTaskShape) {
    setTaskMessage("Loading audio…");
    try {
      const res = await fetch(`/api/tasks/${t.id}/audio`);
      if (!res.ok) {
        setTaskMessage("No audio yet — run the agent first");
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audio.onended = () => URL.revokeObjectURL(url);
      setTaskMessage("");
      void audio.play();
    } catch {
      setTaskMessage("Audio playback failed");
    }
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
        <Link href="/basic" className="text-sm text-muted hover:text-foreground">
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
            placeholder={s.apiKeySet ? "•••••••• saved — type to replace" : "sk-…"}
            autoComplete="off"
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
        <label className="block text-xs text-muted">
          Location (city — used for weather and briefings)
          <input
            value={s.location}
            onChange={(e) => patch({ location: e.target.value })}
            placeholder="Dhaka"
            className="mt-1 w-full rounded-xl border border-border bg-input px-3 py-2 text-sm outline-none focus:border-foreground"
          />
        </label>
        <label className="block text-xs text-muted">
          Embeddings model (optional — enables semantic memory and document search;
          must exist on your provider, e.g. text-embedding-3-small. Blank = keyword search)
          <input
            value={s.embeddingsModel}
            onChange={(e) => patch({ embeddingsModel: e.target.value })}
            placeholder="text-embedding-3-small"
            className="mt-1 w-full rounded-xl border border-border bg-input px-3 py-2 text-sm outline-none focus:border-foreground"
          />
        </label>
        <div className="space-y-2 rounded-xl border border-border p-3">
          <div className="text-xs font-medium text-muted">Image generation</div>
          <label className="flex items-center gap-4 text-xs text-foreground">
            <input
              type="radio"
              checked={s.imageMode === "programmatic"}
              onChange={() => patch({ imageMode: "programmatic" })}
            />
            Programmatic (built-in generative art — free, no model needed)
          </label>
          <label className="flex items-center gap-4 text-xs text-foreground">
            <input
              type="radio"
              checked={s.imageMode === "model"}
              onChange={() => patch({ imageMode: "model" })}
            />
            Model (your provider&apos;s image endpoint)
          </label>
          {s.imageMode === "model" && (
            <label className="block text-xs text-muted">
              Image model (must exist on your provider)
              <input
                value={s.imageModel}
                onChange={(e) => patch({ imageModel: e.target.value })}
                placeholder="e.g. openai/gpt-image-1"
                className="mt-1 w-full rounded-xl border border-border bg-input px-3 py-2 text-sm outline-none focus:border-foreground"
              />
            </label>
          )}
        </div>
        <div className="space-y-2 rounded-xl border border-border p-3">
          <div className="text-xs font-medium text-muted">
            Video generation (agent tool — uses your provider&apos;s OpenAI-compatible /videos endpoint, e.g. sora-2)
          </div>
          <label className="block text-xs text-muted">
            Video model (blank = video generation disabled)
            <input
              value={s.videoModel}
              onChange={(e) => patch({ videoModel: e.target.value })}
              placeholder="e.g. sora-2"
              className="mt-1 w-full rounded-xl border border-border bg-input px-3 py-2 text-sm outline-none focus:border-foreground"
            />
          </label>
        </div>
      </section>

      <section className="space-y-4 rounded-2xl border border-border bg-surface p-6">
        <h2 className="text-sm font-medium text-foreground">Voice</h2>
        <label className="block text-xs text-muted">
          TTS voice (Kokoro neural voices, free)
          <select
            value={VOICE_OPTIONS.some((v) => v.value === s.ttsVoice) ? s.ttsVoice : DEFAULT_VOICE}
            onChange={(e) => patch({ ttsVoice: e.target.value })}
            className="mt-1 w-full rounded-xl border border-border bg-input px-3 py-2 text-sm outline-none focus:border-foreground"
          >
            {VOICE_OPTIONS.map((v) => (
              <option key={v.value} value={v.value}>
                {`${v.name} (${v.desc})`}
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
            placeholder={s.sttApiKeySet ? "•••••••• saved — type to replace" : "gsk_..."}
            autoComplete="off"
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
            className="rounded-full grad-brand px-4 py-2 text-xs font-medium text-white hover:opacity-90"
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
                  {t.hasAudio && (
                    <button
                      onClick={() => playBriefing(t)}
                      className="rounded-full border border-border px-3 py-1.5 text-xs hover:bg-surface-hover"
                    >
                      ▶ Audio
                    </button>
                  )}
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
                    className="rounded-full grad-brand px-4 py-1.5 text-xs font-medium text-white hover:opacity-90"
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

      <section className="space-y-3 rounded-2xl border border-border bg-surface p-6">
        <h2 className="text-sm font-medium text-foreground">Skills</h2>
        <p className="text-xs text-muted">
          Playbooks the agent can follow, installed from any GitHub repo&apos;s SKILL.md
          (owner/repo, default branch). Disabled skills stay installed but are hidden from the agent.
        </p>
        {skills.length === 0 && <p className="text-xs text-muted">No skills installed.</p>}
        <div className="space-y-2">
          {skills.map((skill) => (
            <div key={skill.name} className="flex items-center justify-between gap-2 rounded-xl border border-border px-3 py-2">
              <div className="min-w-0">
                <div className="truncate text-sm text-foreground">{skill.name}</div>
                {skill.description && <div className="truncate text-xs text-muted">{skill.description}</div>}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <label className="flex items-center gap-1 text-xs text-foreground">
                  <input
                    type="checkbox"
                    checked={!disabledSkills.includes(skill.name)}
                    onChange={() => toggleSkillDisabled(skill.name)}
                  />
                  on
                </label>
                <button
                  onClick={() => deleteSkill(skill.name)}
                  className="rounded-full border border-border px-3 py-1.5 text-xs hover:bg-surface-hover"
                >
                  Remove
                </button>
              </div>
            </div>
          ))}
        </div>
        <div className="flex gap-2 border-t border-border pt-3">
          <input
            value={skillRepo}
            onChange={(e) => setSkillRepo(e.target.value)}
            placeholder="owner/repo (SKILL.md at repo root)"
            className="w-full rounded-xl border border-border bg-input px-3 py-2 text-sm outline-none focus:border-foreground"
          />
          <button
            onClick={installSkill}
            className="shrink-0 rounded-full border border-border px-3 py-1.5 text-xs hover:bg-surface-hover"
          >
            Install
          </button>
        </div>
        {skillMessage && <p className="text-xs text-muted">{skillMessage}</p>}
      </section>

      <section className="space-y-3 rounded-2xl border border-border bg-surface p-6">
        <h2 className="text-sm font-medium text-foreground">Documents</h2>
        <p className="text-xs text-muted">
          Upload text documents (.txt, .md, .json) — the agent can search them with citations
          via the search_documents tool. Semantic search needs an embeddings model; otherwise keyword search.
        </p>
        <input
          type="file"
          accept=".txt,.md,.json,text/plain"
          multiple
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            // Clear the input only after the files are fully read — resetting
            // first invalidates the File handles in some Chromium builds (QA-2).
            void (async () => {
              for (const f of files) await uploadDoc(f);
              e.target.value = "";
            })();
          }}
          className="w-full rounded-xl border border-border bg-input px-3 py-2 text-xs file:mr-3 file:rounded-full file:border-0 file:grad-brand file:px-3 file:py-1 file:text-xs file:text-white"
        />
        {docs.length === 0 && <p className="text-xs text-muted">No documents uploaded.</p>}
        <div className="space-y-2">
          {docs.map((d) => (
            <div key={d.id} className="flex items-center justify-between gap-2 rounded-xl border border-border px-3 py-2">
              <div className="min-w-0 text-sm text-foreground">
                <span className="truncate">{d.name}</span>
                <span className="ml-2 text-xs text-muted">{(d.size / 1024).toFixed(1)} KB</span>
              </div>
              <button
                onClick={() => deleteDoc(d.id)}
                className="shrink-0 rounded-full border border-border px-3 py-1.5 text-xs hover:bg-surface-hover"
              >
                Delete
              </button>
            </div>
          ))}
        </div>
        {docMessage && <p className="text-xs text-muted">{docMessage}</p>}
      </section>

      <section className="space-y-3 rounded-2xl border border-border bg-surface p-6">
        <h2 className="text-sm font-medium text-foreground">Notifications</h2>
        <p className="text-xs text-muted">
          Web Push (free, VAPID) — scheduled agents notify this device when a report is ready.
          Requires the installed app or a service worker (production build).
        </p>
        <div className="flex gap-2">
          <button
            onClick={enablePush}
            className="rounded-full grad-brand px-4 py-2 text-xs font-medium text-white hover:opacity-90"
          >
            Enable on this device
          </button>
          <button
            onClick={testPush}
            className="rounded-full border border-border px-3 py-1.5 text-xs hover:bg-surface-hover"
          >
            Send test
          </button>
        </div>
        {pushMessage && <p className="text-xs text-muted">{pushMessage}</p>}
      </section>

      {usage?.totals && (
        <section className="rounded-2xl border border-border bg-surface p-6">
          <h2 className="text-sm font-medium text-foreground">Usage (last 30 days)</h2>
          <p className="mt-1 text-xs text-muted">
            {usage.totals.requests ?? 0} model calls ·{" "}
            {((usage.totals.promptTokens ?? 0) + (usage.totals.completionTokens ?? 0)).toLocaleString()} tokens
          </p>
        </section>
      )}

      <section className="space-y-3 rounded-2xl border border-border bg-surface p-6">
        <h2 className="text-sm font-medium text-foreground">Telegram bridge</h2>
        <p className="text-xs text-muted">
          Chat with JARVIS from Telegram. Free: create a bot with @BotFather, set
          TELEGRAM_BOT_TOKEN + TELEGRAM_WEBHOOK_SECRET env vars, then run{" "}
          <code className="font-mono">node scripts/telegram-set-webhook.mjs</code>. Conversations are
          stateless per message (long-term memories still apply).
        </p>
        <p className="text-xs text-muted">
          Status: {telegramConfigured ? "configured ✓" : "not configured (env vars missing)"}
        </p>
      </section>

      <section className="space-y-3 rounded-2xl border border-border bg-surface p-6">
        <h2 className="text-sm font-medium text-foreground">Backup &amp; restore</h2>
        <p className="text-xs text-muted">
          Download your todos, notes, memories, events and display settings as JSON. Restoring
          replaces the current data — secrets (API keys, tokens) are never included.
        </p>
        <div className="flex flex-wrap gap-2">
          <a href="/api/backup" download className="rounded-full border border-border px-3 py-1.5 text-xs hover:bg-surface-hover">
            Download backup
          </a>
          <label className="cursor-pointer rounded-full border border-border px-3 py-1.5 text-xs hover:bg-surface-hover">
            Restore from file…
            <input
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                void (async () => {
                  setBackupMessage("Restoring…");
                  try {
                    const text = await file.text();
                    const res = await fetch("/api/backup", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: text,
                    });
                    const body = (await res.json().catch(() => null)) as
                      | { restored?: Record<string, number> }
                      | { error?: string }
                      | null;
                    if (res.ok && body && "restored" in body && body.restored) {
                      const r = body.restored;
                      setBackupMessage(
                        `Restored: ${r.todos ?? 0} todos, ${r.notes ?? 0} notes, ${r.memories ?? 0} memories, ${r.events ?? 0} events`,
                      );
                      setTimeout(() => window.location.reload(), 1200);
                    } else if (body && "error" in body) {
                      setBackupMessage(body.error ?? "Restore failed");
                    } else {
                      setBackupMessage("Restore failed");
                    }
                  } catch {
                    setBackupMessage("Restore failed");
                  }
                })();
              }}
            />
          </label>
        </div>
        {backupMessage && <p className="text-xs text-muted">{backupMessage}</p>}
      </section>

      <section className="space-y-3 rounded-2xl border border-border bg-surface p-6">
        <h2 className="text-sm font-medium text-foreground">Hook secret</h2>
        <p className="text-xs text-muted">
          External systems POST to <code className="font-mono">/api/hooks/&lt;source&gt;</code> with
          header <code className="font-mono">x-hook-secret</code> to inject events into JARVIS&apos;s
          context (referenced by automation rules).
        </p>
        <p className="break-all rounded-xl border border-border bg-input px-3 py-2 font-mono text-xs text-muted">
          {s.hookSecret || "(empty — generated on first webhook call)"}
        </p>
      </section>

      <div className="flex items-center gap-3 pb-2">
        <button
          onClick={save}
          disabled={saving}
          className="rounded-full grad-brand px-6 py-2.5 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
        >
          {saving ? "Saving…" : "Save settings"}
        </button>
        {message && <span className="text-xs text-muted">{message}</span>}
      </div>
    </div>
  );
}
