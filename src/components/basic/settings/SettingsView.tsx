"use client";

import { Button } from "@/components/ui/button";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ConfirmProvider } from "@/components/chat/parity/ui";
import { Menu } from "lucide-react";
import { Pane, TopicList, TopicsDrawer } from "./fields";
import {
  loadDocs,
  loadPushPublicKey,
  loadSettings,
  loadSkills,
  loadTasks,
  loadUsage,
  readJson,
  type DocShape,
  type GmailStatus,
  type ScheduledTaskShape,
  type SettingsShape,
  type SkillShape,
  type Topic,
  type UsageShape,
} from "./sections/api";
import { ProviderSection } from "./sections/ProviderSection";
import { ProvidersSection } from "./sections/ProvidersSection";
import { VoiceSection } from "./sections/VoiceSection";
import { FeedsSection } from "./sections/FeedsSection";
import { GmailSection } from "./sections/GmailSection";
import { ScheduledAgentsSection } from "./sections/ScheduledAgentsSection";
import { SkillsSection } from "./sections/SkillsSection";
import { DocumentsSection } from "./sections/DocumentsSection";
import { NotificationsSection } from "./sections/NotificationsSection";
import { UsageSection } from "./sections/UsageSection";
import { BackupSection } from "./sections/BackupSection";
import { TelegramSection } from "./sections/TelegramSection";
import { WebhooksSection } from "./sections/WebhooksSection";
import * as basicKit from "./fields";
import { ProjectsSection, PersonasSection } from "@/components/chat/parity/ProjectsPersonas";
import {
  AppearanceSection,
  DevicesSection,
  DiagnosticsSection,
  ImageStudioSettings,
  McpSection,
  SearchSection,
  SecuritySection,
  StorageSection,
  VoiceInputSection,
} from "@/components/chat/parity/SettingsSections";

/** Two-pane /basic settings: sticky topic sidebar (desktop) / drawer (mobile),
 * one topic at a time right. Form fields autosave; per-topic actions keep
 * buttons. Owns the shared settings state + autosave; sections are
 * presentational (props down, events up) so the topic dots stay live. */
export default function SettingsView() {
  const [s, setS] = useState<SettingsShape | null>(null);
  const [models, setModels] = useState<string[]>([]);
  const [topic, setTopic] = useState<Topic["id"]>("model");
  const [savedFlash, setSavedFlash] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [gmailStatus, setGmailStatus] = useState<GmailStatus>("loading");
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
    loadSettings()
      .then((body) => {
        setS(body);
        setTelegramConfigured(!!body?.telegramConfigured);
      })
      .catch(() => setMessage("Failed to load settings"));
    loadTasks()
      .then(setTasks)
      .catch(() => setTaskMessage("Failed to load scheduled agents"));
    fetch("/api/gmail/auth")
      .then(async (r) => {
        if (!r.ok) {
          const body = await readJson<{ error?: string }>(r);
          return body?.error?.includes("not configured") ? "unconfigured" : "error";
        }
        const body = await readJson<{ connected: boolean }>(r);
        return body?.connected ? "connected" : "disconnected";
      })
      .catch(() => "error")
      .then((v) => setGmailStatus(v as GmailStatus));
    loadSkills()
      .then(({ skills, disabled }) => {
        setSkills(skills);
        setDisabledSkills(disabled);
      })
      .catch(() => setSkillMessage("Failed to load skills"));
    loadDocs()
      .then(setDocs)
      .catch(() => setDocMessage("Failed to load documents"));
    loadUsage()
      .then(setUsage)
      .catch(() => {});
    loadPushPublicKey()
      .then(setPushPublicKey)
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
    const body = await readJson<{ models?: string[]; error?: string }>(res);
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
      body = await readJson<{ authUrl?: string; error?: string }>(res);
    } catch {
      setMessage("Could not reach the server");
      return;
    }
    if (body?.authUrl) window.location.href = body.authUrl;
    else setMessage(body?.error ?? "Gmail connection failed");
  }

  async function refreshSkills() {
    const { skills, disabled } = await loadSkills().catch(() => ({ skills: [], disabled: [] }));
    setSkills(skills);
    setDisabledSkills(disabled);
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
    const body = await readJson<{ installed?: string; error?: string }>(res);
    setSkillMessage(res.ok ? `Installed skill: ${body?.installed}` : (body?.error ?? "Install failed"));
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
    setDocs(await loadDocs().catch(() => []));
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
      const body = await readJson<{ chunks?: number; error?: string }>(res);
      setDocMessage(res.ok ? `Indexed ${file.name} (${body?.chunks} chunks)` : (body?.error ?? "Upload failed"));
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
    const body = await readJson<{ sent?: number }>(res);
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
      body = await readJson<{ task?: ScheduledTaskShape }>(res);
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
      body = await readJson<{ task?: ScheduledTaskShape; error?: string }>(res);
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
      body = await readJson<{ task?: ScheduledTaskShape; error?: string }>(res);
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
      body = await readJson<{ task?: ScheduledTaskShape; error?: string }>(res);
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

  // ---- topic model (5 groups matching OS Settings structure) ----

  const channelsOk = gmailStatus === "connected" || telegramConfigured;
  const channelsWarn = !channelsOk && (gmailStatus === "disconnected" || gmailStatus === "unconfigured");

  const topics: Topic[] = [
    {
      id: "model",
      label: "Model",
      sub: s?.model || "no model set",
      dot: s?.model ? "ok" : "warn",
    },
    {
      id: "knowledge",
      label: "Knowledge",
      sub: `${docs.length} docs · ${skills.length} skills`,
      dot: docs.length > 0 || skills.length > 0 ? "ok" : null,
    },
    {
      id: "channels",
      label: "Channels",
      sub: gmailStatus === "connected" && telegramConfigured ? "Gmail + Telegram" : gmailStatus === "connected" ? "Gmail connected" : telegramConfigured ? "Telegram ready" : "Gmail, Telegram, devices",
      dot: channelsOk ? "ok" : channelsWarn ? "warn" : null,
    },
    {
      id: "automation",
      label: "Automation",
      sub: `${tasks.length} agents · ${pushPublicKey ? "push ready" : "webhooks"}`,
      dot: tasks.length > 0 || pushPublicKey ? "ok" : null,
    },
    {
      id: "system",
      label: "System",
      sub: usage?.totals ? `${usage.totals.requests ?? 0} calls / 30d` : "backup, security, theme",
      dot: null,
    },
  ];

  if (!s) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center text-sm text-muted">
        {message || "Loading settings…"}
      </div>
    );
  }

  return (
    <ConfirmProvider
      panelClassName="border border-border bg-surface text-foreground shadow-xl"
      confirmClassName="bg-red-600 hover:bg-red-500"
    >
    <div className="mx-auto w-full max-w-6xl px-4 py-6 md:px-6 md:py-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Button variant="bare" size="none"
            onClick={() => setDrawerOpen(true)}
            aria-label="Show settings topics"
            className="flex size-10 items-center justify-center rounded-full text-muted hover:bg-surface-hover lg:hidden"
          >
            <Menu className="size-5" />
          </Button>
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

      <TopicsDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        label="Settings topics"
        topics={topics}
        active={topic}
        onPick={(id) => {
          setTopic(id);
          setDrawerOpen(false);
        }}
      />

      <div className="mt-4 flex flex-col gap-5 lg:mt-6 lg:flex-row lg:gap-8">
        {/* desktop sidebar */}
        <nav aria-label="Settings topics" className="hidden w-60 shrink-0 lg:block">
          <div className="sticky top-8 flex flex-col gap-0.5">
            <TopicList topics={topics} active={topic} onPick={setTopic} />
          </div>
        </nav>

        {/* content pane */}
        <div className="min-w-0 flex-1">
          <Pane key={topic}>
            {topic === "model" && (
              <>
                <ProvidersSection />
                <ProviderSection s={s} patch={patch} models={models} onFetchModels={fetchModels} />
                <VoiceSection s={s} patch={patch} />
                <ImageStudioSettings kit={basicKit} />
                <VoiceInputSection kit={basicKit} />
              </>
            )}
            {topic === "knowledge" && (
              <>
                <DocumentsSection docs={docs} message={docMessage} onUpload={uploadDoc} onDelete={deleteDoc} />
                <SkillsSection
                  skills={skills}
                  disabledSkills={disabledSkills}
                  repo={skillRepo}
                  message={skillMessage}
                  onToggleDisabled={toggleSkillDisabled}
                  onDelete={deleteSkill}
                  onRepoChange={setSkillRepo}
                  onInstall={installSkill}
                />
                <FeedsSection s={s} patch={patch} />
                <SearchSection kit={basicKit} />
                <McpSection kit={basicKit} />
                <ProjectsSection kit={basicKit} />
                <PersonasSection kit={basicKit} />
              </>
            )}
            {topic === "channels" && (
              <>
                <GmailSection status={gmailStatus} onConnect={connectGmail} />
                <TelegramSection configured={telegramConfigured} />
                <DevicesSection kit={basicKit} />
              </>
            )}
            {topic === "automation" && (
              <>
                <ScheduledAgentsSection
                  tasks={tasks}
                  editingId={editingId}
                  editCron={editCron}
                  editPrompt={editPrompt}
                  newName={newName}
                  newKind={newKind}
                  newCron={newCron}
                  newPrompt={newPrompt}
                  message={taskMessage}
                  onSetEditCron={setEditCron}
                  onSetEditPrompt={setEditPrompt}
                  onSetNewName={setNewName}
                  onSetNewKind={setNewKind}
                  onSetNewCron={setNewCron}
                  onSetNewPrompt={setNewPrompt}
                  onToggleTask={toggleTask}
                  onPlayAudio={playBriefing}
                  onRunNow={runTaskNow}
                  onToggleEdit={(t) => (editingId === t.id ? setEditingId(null) : startEdit(t))}
                  onSaveEdit={saveTaskEdit}
                  onCreate={createTask}
                />
                <NotificationsSection message={pushMessage} onEnable={enablePush} onTest={testPush} />
                <WebhooksSection hookSecret={s.hookSecret} />
              </>
            )}
            {topic === "system" && (
              <>
                <UsageSection usage={usage} />
                <BackupSection />
                <SecuritySection kit={basicKit} />
                <AppearanceSection kit={basicKit} />
                <StorageSection kit={basicKit} />
                <DiagnosticsSection kit={basicKit} />
              </>
            )}
          </Pane>
        </div>
      </div>
    </div>
    </ConfirmProvider>
  );
}
