"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, LogOut, Menu } from "lucide-react";
import { VOICE_OPTIONS } from "@/lib/voices";
import type { PublicSettings } from "@/lib/settings";
import { cn } from "@/lib/cn";
import { Card, Check, Field, Hint, Radio, Select, TextInput } from "./fields";
import { BackupSection } from "./sections/BackupSection";
import { DocumentsSection } from "./sections/DocumentsSection";
import { FeedsSection } from "./sections/FeedsSection";
import { GmailSection } from "./sections/GmailSection";
import { NotificationsSection } from "./sections/NotificationsSection";
import { ProvidersSection } from "./sections/ProvidersSection";
import { ScheduledAgentsSection } from "./sections/ScheduledAgentsSection";
import { SkillsSection } from "./sections/SkillsSection";
import { TelegramSection } from "./sections/TelegramSection";
import { UsageSection } from "./sections/UsageSection";
import { WebhooksSection } from "./sections/WebhooksSection";
import * as osKit from "./fields";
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

const kit = osKit;

type Form = Pick<
  PublicSettings,
  | "baseUrl"
  | "model"
  | "visionCapable"
  | "toolCapable"
  | "codeExecution"
  | "ttsVoice"
  | "location"
  | "embeddingsModel"
  | "imageMode"
  | "imageModel"
  | "videoModel"
  | "apiKeySet"
  | "sttApiKeySet"
> & { apiKey: string; sttApiKey: string };

/** Values owned by the standalone sections (each saves its own field). */
type Extra = { rssFeeds: string[]; hookSecret: string; telegramConfigured: boolean };

type Load = { state: "idle" | "loading" | "error" } | { state: "ready"; form: Form; extra: Extra };

function toForm(s: PublicSettings): Form {
  return {
    baseUrl: s.baseUrl,
    apiKey: "",
    model: s.model,
    visionCapable: s.visionCapable,
    toolCapable: s.toolCapable,
    codeExecution: s.codeExecution,
    ttsVoice: s.ttsVoice,
    sttApiKey: "",
    location: s.location,
    embeddingsModel: s.embeddingsModel,
    imageMode: s.imageMode,
    imageModel: s.imageModel,
    videoModel: s.videoModel,
    apiKeySet: s.apiKeySet,
    sttApiKeySet: s.sttApiKeySet,
  };
}

const savedKey = "•••••••• SAVED — TYPE TO REPLACE";

/** Scroll-target groups, in page order. Ids are element ids, never hash hrefs
 * (the /os router owns the URL hash). */
const GROUPS = [
  { id: "set-model", label: "MODEL" },
  { id: "set-knowledge", label: "KNOWLEDGE" },
  { id: "set-channels", label: "CHANNELS" },
  { id: "set-automation", label: "AUTOMATION" },
  { id: "set-system", label: "SYSTEM" },
] as const;

/** A labelled band of cards: mono index + title + hairline rule + one-line blurb. */
function Group({
  id,
  index,
  title,
  blurb,
  children,
}: {
  id: string;
  index: string;
  title: string;
  blurb: string;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      className="scroll-mt-[72px] [&:not(:first-child)]:border-t [&:not(:first-child)]:border-os-hairline [&:not(:first-child)]:pt-6"
    >
      <div className="mb-6 flex flex-wrap items-baseline gap-x-5 gap-y-1.5">
        <span className="font-os-mono text-[11px] tracking-[0.2em] text-os-grey">{index}</span>
        <h2 className="text-[15px] font-medium uppercase tracking-[0.08em]">{title}</h2>
        <p className="w-full text-[13px] leading-relaxed text-os-grey-2">{blurb}</p>
      </div>
      {children}
    </section>
  );
}

/** The group list, shared by the desktop sidebar and the mobile drawer. */
function GroupNav({ active, onJump, variant }: { active: string; onJump: (id: string) => void; variant: "sidebar" | "drawer" }) {
  return (
    <>
      {GROUPS.map((g) => (
        <button
          key={g.id}
          type="button"
          onClick={() => onJump(g.id)}
          aria-current={active === g.id ? "true" : undefined}
          className={cn(
            variant === "sidebar"
              ? "rounded-full border px-3.5 py-1.5 text-left font-os-mono text-[10px] tracking-[0.1em] transition-colors duration-250 ease-os"
              : "w-full rounded-xl px-3 py-2.5 text-left font-os-mono text-[11px] tracking-[0.1em] transition-colors duration-250 ease-os",
            active === g.id
              ? "border-os-bright bg-os-bright text-os-ink"
              : "border-transparent text-os-grey hover:border-os-bright/40 hover:text-os-bright",
          )}
        >
          {g.label}
        </button>
      ))}
    </>
  );
}

/** All settings: provider, image, voice + standalone sections. Loads on first open. */
export function SettingsView({ active }: { active: boolean }) {
  const router = useRouter();
  const [load, setLoad] = useState<Load>({ state: "idle" });
  const [models, setModels] = useState<string[] | null>(null);
  const [modelQuery, setModelQuery] = useState("");
  const [status, setStatus] = useState("");
  const [saving, setSaving] = useState(false);
  const [fetching, setFetching] = useState(false);
  const flushRef = useRef(() => {});

  const shouldLoad = active && load.state === "idle";
  useEffect(() => {
    if (!shouldLoad) return;
    const ctrl = new AbortController();
    // Loading state is derived (idle + active) — no synchronous setState here.
    fetch("/api/settings", { signal: ctrl.signal })
      .then((r) =>
        r.ok
          ? (r.json() as Promise<PublicSettings & { telegramConfigured?: boolean }>)
          : Promise.reject(new Error(String(r.status))),
      )
      .then((s) =>
        setLoad({
          state: "ready",
          form: toForm(s),
          extra: { rssFeeds: s.rssFeeds, hookSecret: s.hookSecret, telegramConfigured: Boolean(s.telegramConfigured) },
        }),
      )
      .catch(() => {
        if (!ctrl.signal.aborted) setLoad({ state: "error" });
      });
    return () => ctrl.abort();
  }, [shouldLoad]);

  const form = load.state === "ready" ? load.form : null;
  const dirtyRef = useRef<Set<keyof Form>>(new Set());
  const saveTimer = useRef<number | undefined>(undefined);
  const statusTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => {
    clearTimeout(saveTimer.current);
    clearTimeout(statusTimer.current);
  }, []);

  const note = useCallback((text: string, sticky = false) => {
    setStatus(text);
    clearTimeout(statusTimer.current);
    if (!sticky) statusTimer.current = window.setTimeout(() => setStatus(""), 4000);
  }, []);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => {
    setLoad((l) => (l.state === "ready" ? { ...l, form: { ...l.form, [k]: v } } : l));
    dirtyRef.current.add(k);
    clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => void flushRef.current(), 700);
  };

  /** PUTs only the changed fields; empty key fields are skipped (they'd wipe the
   * stored secret). Server truth is merged back for fields not edited since. */
  const flush = useCallback(async () => {
    clearTimeout(saveTimer.current);
    saveTimer.current = undefined;
    if (!dirtyRef.current.size) return;
    const patch: Record<string, unknown> = {};
    for (const k of dirtyRef.current) {
      const v = form?.[k];
      if ((k === "apiKey" || k === "sttApiKey") && !v) continue;
      patch[k] = v;
    }
    dirtyRef.current.clear();
    if (!Object.keys(patch).length) return;
    setSaving(true);
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (!res.ok) {
        note(`Save failed (${res.status}) — retype the change`, true);
        return;
      }
      const saved = toForm((await res.json()) as PublicSettings);
      const keys = Object.keys(patch) as (keyof Form)[];
      setLoad((l) => {
        if (l.state !== "ready") return l;
        const merged: Form = { ...l.form };
        for (const k of keys) {
          if (dirtyRef.current.has(k)) continue; // user typed again mid-request
          (merged as Record<string, unknown>)[k] = saved[k];
        }
        merged.apiKeySet = saved.apiKeySet;
        merged.sttApiKeySet = saved.sttApiKeySet;
        return { ...l, form: merged };
      });
      note("Saved");
    } catch {
      note("Save failed — network error", true);
    } finally {
      setSaving(false);
    }
  }, [form, note]);
  useEffect(() => {
    flushRef.current = flush;
  }, [flush]);

  async function fetchModels() {
    if (!form) return;
    setFetching(true);
    setStatus("");
    try {
      const res = await fetch("/api/models", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ baseUrl: form.baseUrl, apiKey: form.apiKey }),
      });
      const json = (await res.json()) as { models?: string[]; error?: string };
      if (res.ok && json.models) {
        setModels(json.models);
        note(`${json.models.length} models found`);
      } else {
        note(json.error ?? "Failed to list models", true);
      }
    } catch {
      note("Failed to list models", true);
    } finally {
      setFetching(false);
    }
  }

  // Saved through the settings autosave, not PATCH /api/models: that route
  // edits the ACTIVE provider, which is a profile once any exist.
  function pickModel(m: string) {
    set("model", m);
    note(`Model set: ${m}`);
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    router.replace("/login");
    router.refresh();
  }

  const [group, setGroup] = useState<string>(GROUPS[0].id);
  const [drawerOpen, setDrawerOpen] = useState(false);

  function jumpToGroup(id: string) {
    setGroup(id);
    setDrawerOpen(false);
  }

  const q = modelQuery.trim().toLowerCase();
  const filteredModels = models?.filter((m) => !q || m.toLowerCase().includes(q)) ?? [];
  const link =
    "flex items-center gap-1.5 rounded-full border border-os-hairline px-4 py-2 font-os-mono text-[11px] tracking-[0.08em] text-os-soft transition-colors hover:border-os-bright hover:text-os-bright";

  return (
    <div
      className={cn(
        "h-full overflow-y-auto px-5 pt-[max(32px,env(safe-area-inset-top))] no-scrollbar sm:px-11 md:pt-10",
        "pb-[calc(120px+env(safe-area-inset-bottom))] md:pb-20",
        active && "motion-safe:animate-os-fade-in",
      )}
    >
      {drawerOpen && (
        <div className="fixed inset-0 z-30 bg-black/50 lg:hidden" onClick={() => setDrawerOpen(false)} />
      )}
      <nav
        aria-label="Settings sections"
        className={cn(
          "fixed inset-y-0 left-0 z-40 flex w-64 flex-col gap-1 bg-os-bg p-4 transition-transform lg:hidden",
          drawerOpen ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <p className="mb-2 px-2 font-os-mono text-[11px] tracking-widest text-os-grey">SECTIONS</p>
        <GroupNav active={group} onJump={jumpToGroup} variant="drawer" />
      </nav>

      <header className="mb-8 md:mb-11">
        <div className="mb-3.5 flex items-center gap-3">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Show settings sections"
            className="flex size-10 items-center justify-center rounded-full bg-os-chrome text-os-bright backdrop-blur-md transition-colors hover:bg-os-chrome-hover lg:hidden"
          >
            <Menu className="size-[18px]" />
          </button>
          <span className="block font-os-mono text-[11px] tracking-widest text-os-soft">SYSTEM</span>
        </div>
        <h1 className="text-[clamp(36px,5vw,72px)] leading-[0.94] font-medium tracking-[-0.028em] uppercase">Settings</h1>
        <nav aria-label="More" className="mt-6 flex flex-wrap gap-2">
          <Link href="#/data" className={link}>
            MY DATA <ArrowUpRight aria-hidden className="size-3.5" />
          </Link>
          <Link href="/basic" className={link}>
            BASIC UI <ArrowUpRight aria-hidden className="size-3.5" />
          </Link>
          <button type="button" onClick={() => void logout()} className={link}>
            LOG OUT <LogOut aria-hidden className="size-3.5" />
          </button>
        </nav>
      </header>

      {!form ? (
        <p role="status" className="font-os-mono text-sm text-os-grey-2">
          {load.state === "error" ? (
            <>
              FAILED TO LOAD SETTINGS —{" "}
              <button
                type="button"
                onClick={() => setLoad({ state: "idle" })}
                className="text-os-bright underline underline-offset-[3px] hover:text-os-soft"
              >
                RETRY
              </button>
            </>
          ) : (
            "LOADING SETTINGS…"
          )}
        </p>
      ) : (
        <div className="mt-6 flex flex-col gap-8 lg:mt-8 lg:flex-row lg:gap-10">
          <nav aria-label="Settings sections" className="hidden w-36 shrink-0 lg:block">
            <div className="sticky top-8 flex flex-col gap-1.5">
              <GroupNav active={group} onJump={jumpToGroup} variant="sidebar" />
            </div>
          </nav>

          <div key={group} className="min-w-0 flex-1">
            {group === "set-model" && (
              <Group id="set-model" index="01" title="Model" blurb="Provider, models, voice and generation context. Changes save automatically.">
                <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2 xl:grid-cols-3">
                <ProvidersSection />
                <Card title="Default provider">
            <Hint className="mb-5">Used while no provider profile exists.</Hint>
            <Field label="Base URL">
              <TextInput
                type="url"
                value={form.baseUrl}
                onChange={(e) => set("baseUrl", e.target.value)}
                placeholder="https://openrouter.ai/api/v1"
              />
            </Field>
            <Field label="API key">
              <TextInput
                type="password"
                value={form.apiKey}
                onChange={(e) => set("apiKey", e.target.value)}
                placeholder={form.apiKeySet ? savedKey : "sk-…"}
              />
            </Field>

            <div className="mt-[18px] flex flex-wrap items-center gap-[22px]">
              <button
                type="button"
                onClick={() => void fetchModels()}
                disabled={fetching}
                className="rounded-full bg-os-bright px-4 py-[9px] font-os-mono text-[11px] font-semibold tracking-[0.04em] text-os-ink transition-transform duration-250 ease-os enabled:hover:scale-105 disabled:opacity-50"
              >
                {fetching ? "FETCHING…" : "FETCH /MODELS"}
              </button>
              <span className="font-os-mono text-[11px] tracking-[0.05em] break-all text-os-soft">
                CURRENT: {form.model || "NONE"}
              </span>
            </div>

            {models && (
              <Field label="Search models">
                <TextInput value={modelQuery} onChange={(e) => setModelQuery(e.target.value)} placeholder="Filter by name…" />
                <div className="mt-3.5 flex max-h-[260px] flex-col overflow-y-auto rounded-[10px] border border-os-hairline os-scrollbar">
                  {filteredModels.length === 0 && <p className="px-4 py-2.5 font-os-mono text-xs text-os-grey">No models match.</p>}
                  {filteredModels.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => pickModel(m)}
                      className={cn(
                        "border-b border-os-bright/[0.08] px-4 py-2.5 text-left font-os-mono text-xs break-all transition-colors",
                        m === form.model ? "bg-os-bright/10 text-os-bright" : "text-os-soft hover:bg-os-bright/[0.06] hover:text-os-bright",
                      )}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </Field>
            )}

            <Field label="Model ID (manual)">
              <TextInput value={form.model} onChange={(e) => set("model", e.target.value)} placeholder="provider/model-id" />
            </Field>

            <div className="mt-6 flex flex-wrap gap-x-7 gap-y-3">
              <Check label="Model can see images" checked={form.visionCapable} onChange={(e) => set("visionCapable", e.target.checked)} />
              <Check label="Model supports tools" checked={form.toolCapable} onChange={(e) => set("toolCapable", e.target.checked)} />
              <Check label="Allow code execution" checked={form.codeExecution} onChange={(e) => set("codeExecution", e.target.checked)} />
            </div>

          </Card>

                <Card title="Image & video">
            <div role="radiogroup" aria-label="Image mode" className="mt-2 mb-1.5 flex flex-col gap-3">
              <Radio
                name="imageMode"
                label="Programmatic (built-in generative art — free, no model needed)"
                checked={form.imageMode !== "model"}
                onChange={() => set("imageMode", "programmatic")}
              />
              <Radio
                name="imageMode"
                label="Model (your provider's image endpoint)"
                checked={form.imageMode === "model"}
                onChange={() => set("imageMode", "model")}
              />
            </div>
            <Field label="Image model">
              <TextInput
                value={form.imageModel}
                onChange={(e) => set("imageModel", e.target.value)}
                placeholder="e.g. google/imagen-4"
                disabled={form.imageMode !== "model"}
              />
            </Field>
            <Field label="Video model (blank = video generation disabled)">
              <TextInput value={form.videoModel} onChange={(e) => set("videoModel", e.target.value)} placeholder="e.g. sora-2" />
            </Field>
          </Card>

                <div className="grid grid-cols-1 items-start gap-5 sm:grid-cols-2 lg:col-span-2 xl:col-span-1 xl:grid-cols-1">
                  <Card title="Voice">
            <Field label="TTS voice (Kokoro)">
              <Select value={form.ttsVoice} onChange={(e) => set("ttsVoice", e.target.value)}>
                {VOICE_OPTIONS.map((v) => (
                  <option key={v.value} value={v.value}>
                    {v.name} — {v.desc}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Speech-to-text API key (Groq — enables cloud STT where native speech is blocked)">
              <TextInput
                type="password"
                value={form.sttApiKey}
                onChange={(e) => set("sttApiKey", e.target.value)}
                placeholder={form.sttApiKeySet ? savedKey : "gsk_…"}
              />
            </Field>
          </Card>

                  <Card title="Context">
                    <Hint>Where JARVIS is and how it looks things up.</Hint>
                    <Field label="Location (city, powers weather + briefings)">
                      <TextInput value={form.location} onChange={(e) => set("location", e.target.value)} placeholder="Dhaka" />
                    </Field>
                    <Field label="Embeddings model (semantic search, blank = keyword)">
                      <TextInput
                        value={form.embeddingsModel}
                        onChange={(e) => set("embeddingsModel", e.target.value)}
                        placeholder="text-embedding-3-small"
                      />
                    </Field>
                  </Card>
                </div>
              </div>
              <div className="mt-5 grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
                  <ImageStudioSettings kit={kit} />
                  <VoiceInputSection kit={kit} />
                </div>
              </Group>
            )}

            {group === "set-knowledge" && (
              <Group
                id="set-knowledge"
                index="02"
                title="Knowledge"
                blurb="What JARVIS can read, install and search. Each card saves on its own action."
              >
                <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
                  <div className="grid grid-cols-1 items-start gap-5">
                    <DocumentsSection />
                    <FeedsSection initial={load.state === "ready" ? load.extra.rssFeeds : []} />
                    <SearchSection kit={kit} />
                  </div>
                  <div className="grid grid-cols-1 items-start gap-5">
                    <SkillsSection />
                    <McpSection kit={kit} />
                  </div>
                  <ProjectsSection kit={kit} />
                  <PersonasSection kit={kit} />
                </div>
              </Group>
            )}

            {group === "set-channels" && (
              <Group
                id="set-channels"
                index="03"
                title="Channels"
                blurb="Other doors to JARVIS: email and Telegram. Each card saves on its own action."
              >
                <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
                  <GmailSection />
                  <TelegramSection configured={load.state === "ready" && load.extra.telegramConfigured} />
                  <DevicesSection kit={kit} />
                </div>
              </Group>
            )}

            {group === "set-automation" && (
              <Group
                id="set-automation"
                index="04"
                title="Automation"
                blurb="Scheduled agents, push notifications and inbound webhooks. Each card saves on its own action."
              >
                <div className="grid grid-cols-1 items-start gap-5">
                  <ScheduledAgentsSection />
                  <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
                    <NotificationsSection />
                    <WebhooksSection hookSecret={load.state === "ready" ? load.extra.hookSecret : ""} />
                  </div>
                </div>
              </Group>
            )}

            {group === "set-system" && (
              <Group id="set-system" index="05" title="System" blurb="Usage, backup, security, appearance, storage and diagnostics.">
                <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
                  <UsageSection />
                  <BackupSection />
                  <SecuritySection kit={kit} />
                  <AppearanceSection kit={kit} />
                  <StorageSection kit={kit} />
                  <DiagnosticsSection kit={kit} />
                </div>
              </Group>
            )}
          </div>
        </div>
      )}

      {(status || saving) && (
        <div className="pointer-events-none fixed inset-x-4 bottom-[calc(92px+env(safe-area-inset-bottom))] z-40 flex justify-center sm:bottom-[calc(112px+env(safe-area-inset-bottom))] md:inset-x-auto md:right-11 md:bottom-8 md:justify-end">
          <span
            role="status"
            className="rounded-full border border-os-hairline bg-os-panel px-4 py-2 font-os-mono text-[11px] tracking-[0.08em] text-os-soft"
          >
            {saving ? "SAVING…" : status}
          </span>
        </div>
      )}
    </div>
  );
}
