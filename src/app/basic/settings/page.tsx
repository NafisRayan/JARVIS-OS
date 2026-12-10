"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Menu } from "lucide-react";
import { VOICE_OPTIONS, DEFAULT_VOICE } from "@/lib/voices";
import { cn } from "@/lib/cn";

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

type TopicId =
  | "provider"
  | "voice"
  | "feeds"
  | "skills"
  | "documents"
  | "gmail"
  | "telegram"
  | "agents"
  | "notifications"
  | "ops"
  | "webhooks";

type Dot = "ok" | "warn" | null;
type Topic = { id: TopicId; label: string; sub: string; dot: Dot };

/** Topic status dot: green = healthy, red = needs attention, null = neutral. */
function StatusDot({ dot }: { dot: Dot }) {
  if (dot === "ok") return <span className="size-1.5 shrink-0 rounded-full bg-emerald-400" />;
  if (dot === "warn") return <span className="size-1.5 shrink-0 rounded-full bg-red-400" />;
  return null;
}
/** Fixed-width wrapper so rows without a dot keep the same label alignment. */
function StatusDotSlot({ dot }: { dot: Dot }) {
  return (
    <span className="flex w-2 shrink-0 justify-center">
      <StatusDot dot={dot} />
    </span>
  );
}

/** The topic list, shared by the desktop sidebar and the mobile drawer. */
function TopicList({ topics, active, onPick }: { topics: Topic[]; active: TopicId; onPick: (id: TopicId) => void }) {
  return (
    <>
      {topics.map((t) => (
        <button
          key={t.id}
          onClick={() => onPick(t.id)}
          aria-current={active === t.id ? "true" : undefined}
          className={cn(
            "flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-left transition-colors",
            active === t.id ? "bg-surface-hover text-foreground" : "text-muted hover:bg-surface-hover hover:text-foreground",
          )}
        >
          <StatusDotSlot dot={t.dot} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm">{t.label}</span>
            <span className="block truncate text-xs text-muted">{t.sub}</span>
          </span>
          <span aria-hidden className="text-xs text-muted">
            ▸
          </span>
        </button>
      ))}
    </>
  );
}

/** Two-pane settings: sticky topic sidebar (desktop) / drawer (mobile), one
 * topic at a time right. Form fields autosave; per-topic actions keep buttons. */
export default function SettingsPage() {
  const [s, setS] = useState<SettingsShape | null>(null);
  const [models, setModels] = useState<string[]>([]);
  const [topic, setTopic] = useState<TopicId>("provider");
  const [savedFlash, setSavedFlash] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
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
  const [drawerOpen, setDrawerOpen] = useState(false);

  // ---- autosave (same contract as /os SettingsView: dirty keys, debounced
  // PUT of only those keys; empty key fields are skipped so stored secrets
  // survive). Per-topic actions PUT their own payloads directly.
  const dirty = useRef<Set<keyof SettingsShape>>(new Set());
  const saveTimer = useRef<number | undefined>(undefined);
  const flashTimer = useRef<number | undefined>(undefined);
  const flushRef = useRef(() => {});
  useEffect(
    () => () => {
      clearTimeout(saveTimer.current);
      clearTimeout(flashTimer.current);
    },
    [],
  );

  const noteSaved = useCallback(() => {
    setSavedFlash("Saved");
    clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => setSavedFlash(""), 3000);
  }, []);
  // "Saved" (no checkmark) matches the /os status chip wording.

  const patch = useCallback(
    (p: Partial<SettingsShape>) => {
      setS((prev) => (prev ? { ...prev, ...p } : prev));
      (Object.keys(p) as (keyof SettingsShape)[]).forEach((k) => dirty.current.add(k));
      clearTimeout(saveTimer.current);
      saveTimer.current = window.setTimeout(() => flushRef.current(), 700);
    },
    [],
  );

  const flush = useCallback(async () => {
    clearTimeout(saveTimer.current);
    saveTimer.current = undefined;
    if (!dirty.current.size) return;
    const body: Record<string, unknown> = {};
    for (const k of dirty.current) {
      const v = s?.[k];
      if ((k === "apiKey" || k === "sttApiKey") && !v) continue;
      body[k] = v;
    }
    dirty.current.clear();
    if (!Object.keys(body).length) return;
    setSaving(true);
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (res.ok) noteSaved();
      else setMessage(`Save failed (${res.status}) — retype the change`);
    } catch {
      setMessage("Save failed — network error");
    } finally {
      setSaving(false);
    }
  }, [s, noteSaved]);
  useEffect(() => {
    flushRef.current = () => void flush();
  }, [flush]);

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

  // ---- actions (per-topic; unchanged behaviour) ----

  async function fetchModels() {
    if (!s?.baseUrl || (!s.apiKey && !s.apiKeySet)) {
      setMessage("Enter base URL and API key first");
      return;
    }
    setMessage("Fetching models…");
    let res: Response;
    try {
      res = await fetch("/api/models", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ baseUrl: s.baseUrl, apiKey: s.apiKey }),
      });
    } catch {
      setMessage("Could not reach the server");
      return;
    }
    const body = (await res.json().catch(() => null)) as { models?: string[]; error?: string } | null;
    if (body?.models) {
      setModels(body.models);
      setMessage(`Found ${body.models.length} models`);
    } else {
      setModels([]);
      setMessage(body?.error ?? "Failed to list models — you can type the model ID manually");
    }
  }

  async function connectGmail() {
    let body: { authUrl?: string; error?: string } | null;
    try {
      const res = await fetch("/api/gmail/auth");
      body = (await res.json().catch(() => null)) as { authUrl?: string; error?: string } | null;
    } catch {
      setMessage("Could not reach the server");
      return;
    }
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
    let res: Response;
    try {
      res = await fetch("/api/skills", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ repo }),
      });
    } catch {
      setSkillMessage("Could not reach the server");
      return;
    }
    const body = (await res.json().catch(() => null)) as { installed?: string; error?: string } | null;
    setSkillMessage(res.ok ? `Installed skill: ${body?.installed}` : body?.error ?? "Install failed");
    if (res.ok) {
      setSkillRepo("");
      await refreshSkills();
    }
  }

  async function deleteSkill(name: string) {
    let ok: boolean;
    try {
      const res = await fetch("/api/skills", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      ok = res.ok;
    } catch {
      setSkillMessage("Could not reach the server");
      return;
    }
    setSkillMessage(ok ? `Removed ${name}` : "Remove failed");
    await refreshSkills();
  }

  async function toggleSkillDisabled(name: string) {
    if (!s) return;
    const next = disabledSkills.includes(name)
      ? disabledSkills.filter((n) => n !== name)
      : [...disabledSkills, name];
    setDisabledSkills(next);
    patch({ disabledSkills: JSON.stringify(next) });
    dirty.current.delete("disabledSkills"); // the PUT below owns this write
    let ok: boolean;
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ disabledSkills: JSON.stringify(next) }),
      });
      ok = res.ok;
    } catch {
      setSkillMessage("Could not reach the server");
      return;
    }
    setSkillMessage(ok ? (disabledSkills.includes(name) ? `${name} enabled` : `${name} disabled`) : "Save failed");
  }

  async function refreshDocs() {
    const body = (await fetch("/api/documents").then(async (r) => (await r.json().catch(() => null)) as { documents?: DocShape[] } | null).catch(() => null));
    setDocs(body?.documents ?? []);
  }

  async function uploadDoc(file: File) {
    const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
    const limit = isPdf ? 10_000_000 : 400_000;
    if (file.size > limit) {
      setDocMessage(`File too large (${isPdf ? "10 MB" : "400 KB"} limit)`);
      return;
    }
    setDocMessage(`Indexing ${file.name}…`);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/documents", { method: "POST", body: form });
      const body = (await res.json().catch(() => null)) as { chunks?: number; error?: string } | null;
      setDocMessage(res.ok ? `Indexed ${file.name} (${body?.chunks} chunks)` : body?.error ?? "Upload failed");
      if (res.ok) await refreshDocs();
    } catch (err) {
      setDocMessage(`Could not read or upload ${file.name}: ${err instanceof Error ? err.message : "unknown error"}`);
    }
  }

  async function deleteDoc(id: number) {
    let ok: boolean;
    try {
      const res = await fetch(`/api/documents?id=${id}`, { method: "DELETE" });
      ok = res.ok;
    } catch {
      setDocMessage("Could not reach the server");
      return;
    }
    setDocMessage(ok ? "Deleted" : "Delete failed");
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
    let res: Response;
    try {
      res = await fetch("/api/push/test", { method: "POST" });
    } catch {
      setPushMessage("Could not reach the server");
      return;
    }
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
    let body: { task?: ScheduledTaskShape } | null;
    let ok: boolean;
    try {
      const res = await fetch(`/api/tasks/${t.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: !t.enabled }),
      });
      ok = res.ok;
      body = (await res.json().catch(() => null)) as { task?: ScheduledTaskShape } | null;
    } catch {
      setTaskMessage("Could not reach the server");
      return;
    }
    if (body?.task) replaceTask(body.task);
    else setTaskMessage(ok ? "Updated" : "Toggle failed");
  }

  async function runTaskNow(t: ScheduledTaskShape) {
    setTaskMessage(`Running “${t.name}”…`);
    let body: { task?: ScheduledTaskShape; error?: string } | null;
    let ok: boolean;
    try {
      const res = await fetch(`/api/tasks/${t.id}`, { method: "POST" });
      ok = res.ok;
      body = (await res.json().catch(() => null)) as { task?: ScheduledTaskShape; error?: string } | null;
    } catch {
      setTaskMessage("Could not reach the server");
      return;
    }
    if (body?.task) replaceTask(body.task);
    setTaskMessage(ok ? `“${t.name}” finished — result appears in chat history` : (body?.error ?? "Run failed"));
  }

  function startEdit(t: ScheduledTaskShape) {
    setEditingId(t.id);
    setEditCron(t.cron);
    setEditPrompt(t.prompt);
  }

  async function saveTaskEdit(t: ScheduledTaskShape) {
    let body: { task?: ScheduledTaskShape; error?: string } | null;
    try {
      const res = await fetch(`/api/tasks/${t.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cron: editCron, prompt: editPrompt }),
      });
      body = (await res.json().catch(() => null)) as { task?: ScheduledTaskShape; error?: string } | null;
    } catch {
      setEditingId(null);
      setTaskMessage("Could not reach the server");
      return;
    }
    if (body?.task) replaceTask(body.task);
    setEditingId(null);
    setTaskMessage(body?.task ? `Saved “${t.name}”` : (body?.error ?? "Save failed"));
  }

  async function createTask() {
    if (!newName.trim()) {
      setTaskMessage("Give the agent a name first");
      return;
    }
    let body: { task?: ScheduledTaskShape; error?: string } | null;
    let created: ScheduledTaskShape | undefined;
    try {
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newName, kind: newKind, cron: newCron, prompt: newPrompt }),
      });
      body = (await res.json().catch(() => null)) as { task?: ScheduledTaskShape; error?: string } | null;
      created = body?.task;
    } catch {
      setTaskMessage("Could not reach the server");
      return;
    }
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

  // ---- topic model (labels + live status for the list) ----

  const activeVoice = VOICE_OPTIONS.some((v) => v.value === s?.ttsVoice) ? s?.ttsVoice : DEFAULT_VOICE;
  const voiceLabel = VOICE_OPTIONS.find((v) => v.value === activeVoice)?.name ?? "—";

  const topics: { id: TopicId; label: string; sub: string; dot: Dot }[] = [
    { id: "provider", label: "AI provider", sub: s?.model || "no model set", dot: s?.model ? "ok" : "warn" },
    { id: "voice", label: "Voice", sub: voiceLabel, dot: null },
    { id: "feeds", label: "News feeds", sub: `${s?.rssFeeds.length ?? 0} feeds`, dot: (s?.rssFeeds.length ?? 0) > 0 ? "ok" : null },
    { id: "skills", label: "Skills", sub: `${skills.length} installed`, dot: skills.length > 0 ? "ok" : null },
    { id: "documents", label: "Documents", sub: `${docs.length} indexed`, dot: null },
    {
      id: "gmail",
      label: "Gmail",
      sub: gmailStatus === "connected" ? "connected" : gmailStatus === "unconfigured" ? "env vars missing" : gmailStatus === "loading" ? "checking…" : gmailStatus === "error" ? "status unknown" : "not connected",
      dot: gmailStatus === "connected" ? "ok" : gmailStatus === "disconnected" || gmailStatus === "unconfigured" ? "warn" : null,
    },
    { id: "telegram", label: "Telegram", sub: telegramConfigured ? "configured" : "not configured", dot: telegramConfigured ? "ok" : "warn" },
    { id: "agents", label: "Scheduled agents", sub: `${tasks.length} agents`, dot: null },
    { id: "notifications", label: "Notifications", sub: pushPublicKey ? "server ready" : "not configured", dot: pushPublicKey ? "ok" : null },
    {
      id: "ops",
      label: "Usage & backup",
      sub: usage?.totals ? `${usage.totals.requests ?? 0} calls / 30d` : "—",
      dot: null,
    },
    { id: "webhooks", label: "Webhooks", sub: s?.hookSecret ? "secret active" : "no secret yet", dot: null },
  ];

  if (!s) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-muted">
        {message || "Loading settings…"}
      </div>
    );
  }

  const inputCls = "mt-1 w-full rounded-xl border border-border bg-input px-3 py-2 text-base outline-none focus:border-foreground md:text-sm";
  const labelCls = "block text-xs text-muted";
  const btnGhost = "rounded-full border border-border px-3 py-1.5 text-xs hover:bg-surface-hover";
  const btnBrand = "rounded-full grad-brand-deep px-4 py-2 text-xs font-medium text-white hover:opacity-90";

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 md:px-6 md:py-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setDrawerOpen(true)}
            aria-label="Show settings topics"
            className="flex size-10 items-center justify-center rounded-full text-muted hover:bg-surface-hover md:hidden"
          >
            <Menu className="size-5" />
          </button>
          <h1 className="text-heading text-foreground">Settings</h1>
        </div>
        <div className="flex items-center gap-4">
          <a href="/os" className="text-sm text-muted hover:text-foreground">
            OS UI ↗
          </a>
          <Link href="/basic" className="text-sm text-muted hover:text-foreground">
            ← Back to chat
          </Link>
        </div>
      </div>
      <div className="mt-1 flex h-5 items-center gap-3 text-xs text-muted">
        {saving && <span>Saving…</span>}
        {!saving && savedFlash && <span className="text-emerald-400">{savedFlash}</span>}
        {message && (
          <span role="status" className="truncate">
            {message}
          </span>
        )}
      </div>

      {drawerOpen && (
        <div className="fixed inset-0 z-30 bg-black/40 md:hidden" onClick={() => setDrawerOpen(false)} />
      )}
      <nav
        aria-label="Settings topics"
        className={cn(
          "fixed inset-y-0 left-0 z-40 flex w-72 flex-col bg-background p-3 transition-transform md:hidden",
          drawerOpen ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <p className="mb-2 px-3 text-sm font-medium text-muted">Topics</p>
        <TopicList
          topics={topics}
          active={topic}
          onPick={(id) => {
            setTopic(id);
            setDrawerOpen(false);
          }}
        />
      </nav>

      <div className="mt-4 flex flex-col gap-5 md:mt-6 md:flex-row md:gap-8">
        {/* desktop sidebar */}
        <nav aria-label="Settings topics" className="hidden w-60 shrink-0 md:block">
          <div className="sticky top-8 flex flex-col gap-0.5">
            <TopicList topics={topics} active={topic} onPick={setTopic} />
          </div>
        </nav>

        {/* content pane */}
        <div className="min-w-0 flex-1">
          <div className="max-w-2xl space-y-4 rounded-2xl border border-border bg-surface p-4 sm:p-6" key={topic}>
            {topic === "provider" && (
              <>
                <h2 className="text-sm font-medium text-foreground">AI provider (any OpenAI-compatible API)</h2>
                <label className={labelCls}>
                  Base URL
                  <input value={s.baseUrl} onChange={(e) => patch({ baseUrl: e.target.value })} placeholder="https://api.openai.com/v1  ·  https://openrouter.ai/api/v1  ·  http://localhost:11434/v1" className={inputCls} />
                </label>
                <label className={labelCls}>
                  API key
                  <input type="password" value={s.apiKey} onChange={(e) => patch({ apiKey: e.target.value })} placeholder={s.apiKeySet ? "•••••••• saved — type to replace" : "sk-…"} autoComplete="off" className={inputCls} />
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <button onClick={fetchModels} className={btnGhost}>
                    Fetch /models
                  </button>
                  {s.model && <span className="text-xs text-accent">Current: {s.model}</span>}
                </div>
                {models.length > 0 ? (
                  <label className={labelCls}>
                    Model
                    <select value={s.model} onChange={(e) => patch({ model: e.target.value })} className={inputCls}>
                      <option value="">— select a model —</option>
                      {models.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <label className={labelCls}>
                    Model ID (manual)
                    <input value={s.model} onChange={(e) => patch({ model: e.target.value })} placeholder="gpt-4o-mini" className={inputCls} />
                  </label>
                )}
                <div className="flex flex-wrap gap-x-6 gap-y-2 pt-1">
                  <label className="flex items-center gap-2 text-xs text-foreground">
                    <input type="checkbox" checked={s.visionCapable} onChange={(e) => patch({ visionCapable: e.target.checked })} />
                    Model can see images
                  </label>
                  <label className="flex items-center gap-2 text-xs text-foreground">
                    <input type="checkbox" checked={s.toolCapable} onChange={(e) => patch({ toolCapable: e.target.checked })} />
                    Model supports tools
                  </label>
                  <label className="flex items-center gap-2 text-xs text-foreground">
                    <input type="checkbox" checked={s.codeExecution} onChange={(e) => patch({ codeExecution: e.target.checked })} />
                    Allow code execution
                  </label>
                </div>
                <label className={labelCls}>
                  Location (city — used for weather and briefings)
                  <input value={s.location} onChange={(e) => patch({ location: e.target.value })} placeholder="Dhaka" className={inputCls} />
                </label>
                <label className={labelCls}>
                  Embeddings model (optional — enables semantic memory and document search;
                  must exist on your provider, e.g. text-embedding-3-small. Blank = keyword search)
                  <input value={s.embeddingsModel} onChange={(e) => patch({ embeddingsModel: e.target.value })} placeholder="text-embedding-3-small" className={inputCls} />
                </label>
                <div className="space-y-2 rounded-xl border border-border p-3">
                  <div className="text-xs font-medium text-muted">Image generation</div>
                  <label className="flex items-start gap-3 text-xs text-foreground">
                    <input type="radio" className="mt-0.5" checked={s.imageMode === "programmatic"} onChange={() => patch({ imageMode: "programmatic" })} />
                    Programmatic (built-in generative art — free, no model needed)
                  </label>
                  <label className="flex items-start gap-3 text-xs text-foreground">
                    <input type="radio" className="mt-0.5" checked={s.imageMode === "model"} onChange={() => patch({ imageMode: "model" })} />
                    Model (your provider&apos;s image endpoint)
                  </label>
                  {s.imageMode === "model" && (
                    <label className={labelCls}>
                      Image model (must exist on your provider)
                      <input value={s.imageModel} onChange={(e) => patch({ imageModel: e.target.value })} placeholder="e.g. openai/gpt-image-1" className={inputCls} />
                    </label>
                  )}
                </div>
                <div className="space-y-2 rounded-xl border border-border p-3">
                  <div className="text-xs font-medium text-muted">
                    Video generation (agent tool — uses your provider&apos;s OpenAI-compatible /videos endpoint, e.g. sora-2)
                  </div>
                  <label className={labelCls}>
                    Video model (blank = video generation disabled)
                    <input value={s.videoModel} onChange={(e) => patch({ videoModel: e.target.value })} placeholder="e.g. sora-2" className={inputCls} />
                  </label>
                </div>
              </>
            )}

            {topic === "voice" && (
              <>
                <h2 className="text-sm font-medium text-foreground">Voice</h2>
                <label className={labelCls}>
                  TTS voice (Kokoro neural voices, free)
                  <select value={VOICE_OPTIONS.some((v) => v.value === s.ttsVoice) ? s.ttsVoice : DEFAULT_VOICE} onChange={(e) => patch({ ttsVoice: e.target.value })} className={inputCls}>
                    {VOICE_OPTIONS.map((v) => (
                      <option key={v.value} value={v.value}>
                        {`${v.name} (${v.desc})`}
                      </option>
                    ))}
                  </select>
                </label>
                <label className={labelCls}>
                  Speech-to-text API key (Groq — free at console.groq.com; enables instant
                  voice transcription in browsers where native speech is blocked)
                  <input type="password" value={s.sttApiKey} onChange={(e) => patch({ sttApiKey: e.target.value })} placeholder={s.sttApiKeySet ? "•••••••• saved — type to replace" : "gsk_..."} autoComplete="off" className={inputCls} />
                </label>
              </>
            )}

            {topic === "feeds" && (
              <>
                <h2 className="text-sm font-medium text-foreground">News feeds (RSS, one per line)</h2>
                <textarea value={s.rssFeeds.join("\n")} onChange={(e) => patch({ rssFeeds: e.target.value.split("\n") })} rows={10} spellCheck={false} className="w-full rounded-xl border border-border bg-input px-3 py-2 font-mono text-xs outline-none focus:border-foreground" />
                <p className="text-xs text-muted">Autosaves shortly after you stop typing.</p>
              </>
            )}

            {topic === "gmail" && (
              <>
                <h2 className="text-sm font-medium text-foreground">Gmail</h2>
                <p className="text-xs text-muted">
                  {gmailStatus === "connected" && "Connected ✓ — JARVIS can read your inbox and create drafts."}
                  {gmailStatus === "disconnected" && "Not connected yet."}
                  {gmailStatus === "unconfigured" && "Requires GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET in .env.local (see README)."}
                  {gmailStatus === "loading" && "Checking…"}
                  {gmailStatus === "error" && "Status unknown — check server logs."}
                </p>
                {gmailStatus !== "connected" && gmailStatus !== "unconfigured" && (
                  <button onClick={connectGmail} className={btnBrand}>
                    Connect Gmail
                  </button>
                )}
              </>
            )}

            {topic === "agents" && (
              <>
                <h2 className="text-sm font-medium text-foreground">Scheduled agents</h2>
                <p className="text-xs text-muted">
                  Run on a 5-field cron schedule (UTC) and post their report to chat history.
                  “digest” composes a full briefing; “monitor” only reports changes against your memories.
                </p>
                {tasks.length === 0 && <p className="text-xs text-muted">No scheduled agents yet.</p>}
                <div className="space-y-3">
                  {tasks.map((t) => (
                    <div key={t.id} className="space-y-2 rounded-xl border border-border px-3 py-2.5">
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0">
                          <div className="truncate text-sm text-foreground">
                            {t.name} <span className="text-xs text-muted">· {t.kind}</span>
                          </div>
                          <div className="text-xs text-muted">
                            <span className="font-mono">{t.cron}</span> · last run{" "}
                            {t.lastRunAt ? new Date(t.lastRunAt).toLocaleString() : "never"}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="flex items-center gap-1 text-xs text-foreground">
                            <input type="checkbox" checked={t.enabled} onChange={() => toggleTask(t)} />
                            on
                          </label>
                          {t.hasAudio && (
                            <button onClick={() => playBriefing(t)} className={btnGhost}>
                              ▶ Audio
                            </button>
                          )}
                          <button onClick={() => runTaskNow(t)} className={btnGhost}>
                            Run now
                          </button>
                          <button onClick={() => (editingId === t.id ? setEditingId(null) : startEdit(t))} className={btnGhost}>
                            {editingId === t.id ? "Close" : "Edit"}
                          </button>
                        </div>
                      </div>
                      {editingId === t.id && (
                        <div className="space-y-2 border-t border-border pt-2">
                          <label className={labelCls}>
                            Cron (5 fields, UTC)
                            <input value={editCron} onChange={(e) => setEditCron(e.target.value)} className="mt-1 w-full rounded-xl border border-border bg-input px-3 py-2 font-mono text-base outline-none focus:border-foreground md:text-sm" />
                          </label>
                          <label className={labelCls}>
                            Extra instructions
                            <textarea value={editPrompt} onChange={(e) => setEditPrompt(e.target.value)} rows={2} className="w-full rounded-xl border border-border bg-input px-3 py-2 text-base outline-none focus:border-foreground md:text-sm" />
                          </label>
                          <button onClick={() => saveTaskEdit(t)} className={btnBrand}>
                            Save changes
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
                <div className="space-y-2 border-t border-border pt-4">
                  <div className="text-xs font-medium text-muted">New agent</div>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Name (e.g. Evening digest)" className="w-full min-w-0 flex-1 rounded-xl border border-border bg-input px-3 py-2 text-base outline-none focus:border-foreground md:text-sm" />
                    <select value={newKind} onChange={(e) => setNewKind(e.target.value === "monitor" ? "monitor" : "digest")} className="rounded-xl border border-border bg-input px-3 py-2 text-base outline-none focus:border-foreground md:text-sm">
                      <option value="digest">digest</option>
                      <option value="monitor">monitor</option>
                    </select>
                    <input value={newCron} onChange={(e) => setNewCron(e.target.value)} placeholder="0 13 * * *" className="w-full rounded-xl border border-border bg-input px-3 py-2 font-mono text-base outline-none focus:border-foreground sm:w-36 md:text-sm" />
                  </div>
                  <textarea value={newPrompt} onChange={(e) => setNewPrompt(e.target.value)} rows={2} placeholder="Extra instructions (optional)" className="w-full rounded-xl border border-border bg-input px-3 py-2 text-base outline-none focus:border-foreground md:text-sm" />
                  <button onClick={createTask} className={btnGhost}>
                    Create agent
                  </button>
                </div>
                {taskMessage && <p className="text-xs text-muted">{taskMessage}</p>}
              </>
            )}

            {topic === "skills" && (
              <>
                <h2 className="text-sm font-medium text-foreground">Skills</h2>
                <p className="text-xs text-muted">
                  Playbooks the agent can follow, installed from any GitHub repo&apos;s SKILL.md
                  (owner/repo, default branch). Disabled skills stay installed but are hidden from the agent.
                </p>
                {skills.length === 0 && <p className="text-xs text-muted">No skills installed.</p>}
                <div className="space-y-2">
                  {skills.map((skill) => (
                    <div key={skill.name} className="flex flex-col gap-2 rounded-xl border border-border px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <div className="truncate text-sm text-foreground">{skill.name}</div>
                        {skill.description && <div className="truncate text-xs text-muted">{skill.description}</div>}
                      </div>
                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        <label className="flex items-center gap-1 text-xs text-foreground">
                          <input type="checkbox" checked={!disabledSkills.includes(skill.name)} onChange={() => toggleSkillDisabled(skill.name)} />
                          on
                        </label>
                        <button onClick={() => deleteSkill(skill.name)} className={btnGhost}>
                          Remove
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="flex flex-col gap-2 border-t border-border pt-3 sm:flex-row">
                  <input value={skillRepo} onChange={(e) => setSkillRepo(e.target.value)} placeholder="owner/repo (SKILL.md at repo root)" className="w-full min-w-0 flex-1 rounded-xl border border-border bg-input px-3 py-2 text-base outline-none focus:border-foreground md:text-sm" />
                  <button onClick={installSkill} className="shrink-0 self-start rounded-full border border-border px-3 py-2 text-xs hover:bg-surface-hover sm:py-1.5">
                    Install
                  </button>
                </div>
                {skillMessage && <p className="text-xs text-muted">{skillMessage}</p>}
              </>
            )}

            {topic === "documents" && (
              <>
                <h2 className="text-sm font-medium text-foreground">Documents</h2>
                <p className="text-xs text-muted">
                  Upload text or PDF documents (.txt, .md, .pdf; PDFs up to 10 MB) — the agent can search them with citations
                  via the search_documents tool. Semantic search needs an embeddings model; otherwise keyword search.
                </p>
                <input
                  type="file"
                  accept=".txt,.md,.json,.pdf,application/pdf,text/plain,application/json"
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
                    <div key={d.id} className="flex flex-col gap-2 rounded-xl border border-border px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0 text-sm text-foreground">
                        <span className="truncate">{d.name}</span>
                        <span className="ml-2 text-xs text-muted">{(d.size / 1024).toFixed(1)} KB</span>
                      </div>
                      <button onClick={() => deleteDoc(d.id)} className="shrink-0 self-start rounded-full border border-border px-3 py-1.5 text-xs hover:bg-surface-hover">
                        Delete
                      </button>
                    </div>
                  ))}
                </div>
                {docMessage && <p className="text-xs text-muted">{docMessage}</p>}
              </>
            )}

            {topic === "notifications" && (
              <>
                <h2 className="text-sm font-medium text-foreground">Notifications</h2>
                <p className="text-xs text-muted">
                  Web Push (free, VAPID) — scheduled agents notify this device when a report is ready.
                  Requires the installed app or a service worker (production build).
                </p>
                <div className="flex flex-wrap gap-2">
                  <button onClick={enablePush} className={btnBrand}>
                    Enable on this device
                  </button>
                  <button onClick={testPush} className={btnGhost}>
                    Send test
                  </button>
                </div>
                {pushMessage && <p className="text-xs text-muted">{pushMessage}</p>}
              </>
            )}

            {topic === "ops" && (
              <>
                <h2 className="text-sm font-medium text-foreground">Usage (last 30 days)</h2>
                <p className="text-xs text-muted">
                  {usage?.totals
                    ? `${usage.totals.requests ?? 0} model calls · ${((usage.totals.promptTokens ?? 0) + (usage.totals.completionTokens ?? 0)).toLocaleString()} tokens`
                    : "No usage recorded yet."}
                </p>
                <h2 className="pt-2 text-sm font-medium text-foreground">Backup &amp; restore</h2>
                <p className="text-xs text-muted">
                  Download your todos, notes, memories, events and display settings as JSON. Restoring
                  replaces the current data — secrets (API keys, tokens) are never included.
                </p>
                <div className="flex flex-wrap gap-2">
                  <a href="/api/backup" download className={btnGhost}>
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
              </>
            )}

            {topic === "telegram" && (
              <>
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
              </>
            )}

            {topic === "webhooks" && (
              <>
                <h2 className="text-sm font-medium text-foreground">Hook secret</h2>
                <p className="text-xs text-muted">
                  External systems POST to <code className="font-mono">/api/hooks/&lt;source&gt;</code> with
                  header <code className="font-mono">x-hook-secret</code> to inject events into JARVIS&apos;s
                  context (referenced by automation rules).
                </p>
                <p className="break-all rounded-xl border border-border bg-input px-3 py-2 font-mono text-xs text-muted">
                  {s.hookSecret || "(empty — generated on first webhook call)"}
                </p>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
