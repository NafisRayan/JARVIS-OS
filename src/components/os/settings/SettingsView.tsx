"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, LogOut } from "lucide-react";
import { VOICE_OPTIONS } from "@/lib/voices";
import type { PublicSettings } from "@/lib/settings";
import { cn } from "@/lib/cn";
import { Card, Check, Field, Hint, Radio, Select, TextInput } from "./fields";
import { BackupSection } from "./sections/BackupSection";
import { DocumentsSection } from "./sections/DocumentsSection";
import { FeedsSection } from "./sections/FeedsSection";
import { GmailSection } from "./sections/GmailSection";
import { NotificationsSection } from "./sections/NotificationsSection";
import { ScheduledAgentsSection } from "./sections/ScheduledAgentsSection";
import { SkillsSection } from "./sections/SkillsSection";
import { TelegramSection } from "./sections/TelegramSection";
import { UsageSection } from "./sections/UsageSection";
import { WebhooksSection } from "./sections/WebhooksSection";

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

/** A labelled band of cards: mono index + title + save-scope hint, hairline rule,
 * one-line blurb. Groups stack full-width so card rows never leave holes. */
function Group({
  id,
  index,
  title,
  blurb,
  hint,
  children,
}: {
  id: string;
  index: string;
  title: string;
  blurb: string;
  hint?: string;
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
        {hint && (
          <span className="ml-auto font-os-mono text-[10px] tracking-[0.1em] text-os-grey">{hint}</span>
        )}
        <p className="w-full text-[13px] leading-relaxed text-os-grey-2">{blurb}</p>
      </div>
      {children}
    </section>
  );
}

/** Sticky in-page jump strip (mono pills on a blurred black band). */
function SectionNav({ active, onJump }: { active: string; onJump: (id: string) => void }) {
  return (
    <nav
      aria-label="Settings sections"
      className="sticky top-0 z-30 -mx-5 border-b border-os-hairline bg-os-bg/85 px-5 backdrop-blur-[10px] sm:-mx-11 sm:px-11"
    >
      <div className="no-scrollbar flex gap-2 overflow-x-auto py-3">
        {GROUPS.map((g) => (
          <button
            key={g.id}
            type="button"
            onClick={() => onJump(g.id)}
            aria-current={active === g.id ? "true" : undefined}
            className={cn(
              "shrink-0 rounded-full border px-3.5 py-1.5 font-os-mono text-[10px] tracking-[0.1em] transition-colors duration-250 ease-os",
              active === g.id
                ? "border-white bg-white text-os-ink"
                : "border-os-hairline text-os-grey hover:border-white/40 hover:text-white",
            )}
          >
            {g.label}
          </button>
        ))}
      </div>
    </nav>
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
  const set = <K extends keyof Form>(k: K, v: Form[K]) =>
    setLoad((l) => (l.state === "ready" ? { ...l, form: { ...l.form, [k]: v } } : l));

  async function save() {
    if (!form) return;
    setSaving(true);
    setStatus("");
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      if (res.ok) {
        const saved = toForm((await res.json()) as PublicSettings);
        setLoad((l) => (l.state === "ready" ? { ...l, form: saved } : l));
        setStatus("Saved");
      } else {
        setStatus(`Save failed (${res.status})`);
      }
    } catch {
      setStatus("Save failed — network error");
    } finally {
      setSaving(false);
    }
  }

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
        setStatus(`${json.models.length} models found`);
      } else {
        setStatus(json.error ?? "Failed to list models");
      }
    } catch {
      setStatus("Failed to list models");
    } finally {
      setFetching(false);
    }
  }

  async function pickModel(m: string) {
    const res = await fetch("/api/models", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: m }),
    }).catch(() => null);
    if (res?.ok) {
      set("model", m);
      setStatus(`Model set: ${m}`);
    } else {
      setStatus("Model change failed");
    }
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    router.replace("/login");
    router.refresh();
  }

  const formReady = load.state === "ready";
  const [activeGroup, setActiveGroup] = useState<string>(GROUPS[0].id);
  const scrollerRef = useRef<HTMLDivElement | null>(null);

  // Highlight the strip pill for the group currently in view.
  useEffect(() => {
    const sc = scrollerRef.current;
    if (!formReady || !sc) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const line = sc.getBoundingClientRect().top + 140;
      let current: string = GROUPS[0].id;
      for (const g of GROUPS) {
        const el = document.getElementById(g.id);
        if (el && el.getBoundingClientRect().top <= line) current = g.id;
      }
      setActiveGroup(current);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    sc.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      sc.removeEventListener("scroll", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [formReady]);

  function jumpToGroup(id: string) {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const q = modelQuery.trim().toLowerCase();
  const filteredModels = models?.filter((m) => !q || m.toLowerCase().includes(q)) ?? [];
  const link =
    "flex items-center gap-1.5 rounded-full border border-os-hairline px-4 py-2 font-os-mono text-[11px] tracking-[0.08em] text-os-soft transition-colors hover:border-white hover:text-white";

  return (
    <div
      ref={scrollerRef}
      className={cn(
        "h-full overflow-y-auto px-5 pt-[max(32px,env(safe-area-inset-top))] no-scrollbar sm:px-11 md:pt-10",
        "pb-[calc(190px+env(safe-area-inset-bottom))] md:pb-[110px]",
        active && "motion-safe:animate-os-fade-in",
      )}
    >
      <header className="mb-8 md:mb-11 md:pr-[440px]">
        <span className="mb-3.5 block font-os-mono text-[11px] tracking-widest text-[#cfcfcf]">SYSTEM</span>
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
          {load.state === "error" ? "FAILED TO LOAD SETTINGS" : "LOADING SETTINGS…"}
        </p>
      ) : (
        <>
          <SectionNav active={activeGroup} onJump={jumpToGroup} />

          <div className="mt-8 flex flex-col gap-10">
            <Group
              id="set-model"
              index="01"
              title="Model"
              hint="SAVED WITH SAVE SETTINGS"
              blurb="Provider, models, voice and generation context. Applied together when you save."
            >
              <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2 xl:grid-cols-3">
                <Card title="AI provider">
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
                className="rounded-full bg-[#efefef] px-4 py-[9px] font-os-mono text-[11px] font-semibold tracking-[0.04em] text-[#111] transition-transform duration-250 ease-os enabled:hover:scale-105 disabled:opacity-50"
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
                      onClick={() => void pickModel(m)}
                      className={cn(
                        "border-b border-white/[0.08] px-4 py-2.5 text-left font-os-mono text-xs break-all transition-colors",
                        m === form.model ? "bg-white/10 text-white" : "text-os-soft hover:bg-white/[0.06] hover:text-white",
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

                <div className="grid grid-cols-1 items-start gap-5 sm:grid-cols-2 xl:grid-cols-1">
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
            </Group>

            <Group
              id="set-knowledge"
              index="02"
              title="Knowledge"
              hint="SAVES INSTANTLY"
              blurb="What JARVIS can read, install and search."
            >
              <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
                <div className="grid grid-cols-1 items-start gap-5">
                  <DocumentsSection />
                  <FeedsSection initial={load.state === "ready" ? load.extra.rssFeeds : []} />
                </div>
                <SkillsSection />
              </div>
            </Group>

            <Group
              id="set-channels"
              index="03"
              title="Channels"
              hint="SAVES INSTANTLY"
              blurb="Other doors to JARVIS: email and Telegram."
            >
              <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
                <GmailSection />
                <TelegramSection configured={load.state === "ready" && load.extra.telegramConfigured} />
              </div>
            </Group>

            <Group
              id="set-automation"
              index="04"
              title="Automation"
              hint="SAVES INSTANTLY"
              blurb="Scheduled agents, push notifications and inbound webhooks."
            >
              <div className="grid grid-cols-1 items-start gap-5">
                <ScheduledAgentsSection />
                <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
                  <NotificationsSection />
                  <WebhooksSection hookSecret={load.state === "ready" ? load.extra.hookSecret : ""} />
                </div>
              </div>
            </Group>

            <Group id="set-system" index="05" title="System" blurb="Usage, backup and restore.">
              <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
                <UsageSection />
                <BackupSection />
              </div>
            </Group>
          </div>
        </>
      )}

      {form && (
        <div className="fixed inset-x-4 bottom-[calc(92px+env(safe-area-inset-bottom))] z-40 sm:bottom-[calc(112px+env(safe-area-inset-bottom))] md:inset-x-auto md:right-11 md:bottom-6">
          <div className="flex items-center gap-3 rounded-full border border-os-hairline bg-os-chrome p-2 pl-5 shadow-[0_16px_48px_rgba(0,0,0,0.55)] backdrop-blur-[10px]">
            {status && (
              <span
                role="status"
                className="min-w-0 flex-1 truncate font-os-mono text-[11px] tracking-[0.05em] text-os-soft md:flex-none"
              >
                {status}
              </span>
            )}
            <button
              type="button"
              onClick={() => void save()}
              disabled={saving}
              className="ml-auto shrink-0 rounded-full bg-white px-7 py-3 text-[15px] font-medium text-os-ink transition-transform duration-250 ease-os enabled:hover:scale-[1.04] disabled:opacity-50 md:px-9 md:py-3.5 md:text-[16px]"
            >
              {saving ? "SAVING…" : "SAVE SETTINGS"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
