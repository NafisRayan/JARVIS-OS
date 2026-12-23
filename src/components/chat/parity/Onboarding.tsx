"use client";

import { useCallback, useEffect, useState } from "react";
import { Option, SelectMenu } from "./ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CheckCircle2, Circle, HelpCircle, X } from "lucide-react";
import { PROVIDER_PRESETS, PROVIDER_KINDS, type ProviderKind } from "@/lib/provider-presets";
import { useT } from "@/lib/i18n";
import { refreshProviders } from "../providers-store";

type Setup = {
  showWizard: boolean;
  setupDone: boolean;
  featurePicks: string[];
  checklist: Array<{ id: string; label: string; done: boolean }>;
  progress: number;
};

const PICKS: Array<[string, string]> = [
  ["voice", "🎙️ Talking hands-free"],
  ["research", "🔎 Research & news"],
  ["email", "✉️ Email & calendar"],
  ["images", "🎨 Images & video"],
  ["writing", "✍️ Writing help"],
  ["code", "💻 Running code"],
];

const card = "max-h-[calc(100dvh-32px)] w-full max-w-lg overflow-auto rounded-2xl border border-white/15 bg-neutral-950 p-6 text-white shadow-2xl";
const input = "mt-1 w-full rounded-xl border border-white/20 bg-black px-3 py-2.5 text-sm outline-none focus:border-white";
const btn = "rounded-full bg-white px-5 py-2 text-sm font-medium text-black disabled:opacity-40";
const ghost = "rounded-full border border-white/25 px-5 py-2 text-sm disabled:opacity-100";

export function useSetup() {
  const [setup, setSetup] = useState<Setup | null>(null);
  const reload = useCallback(async () => {
    const r = await fetch("/api/setup").catch(() => null);
    if (r?.ok) setSetup(await r.json());
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- mount-time fetch / external sync
    void reload();
  }, [reload]);
  return [setup, reload] as const;
}

/** First-run wizard: provider → "what you use" → voice test (Task 8.5). */
export function SetupWizard({ setup, onClose }: { setup: Setup; onClose: () => void }) {
  const t = useT();
  const [step, setStep] = useState(0);
  const [kind, setKind] = useState<ProviderKind>("openrouter");
  const [form, setForm] = useState({ baseUrl: PROVIDER_PRESETS.openrouter.baseUrl, apiKey: "", model: "" });
  const [models, setModels] = useState<string[]>([]);
  const [msg, setMsg] = useState("");
  const [picks, setPicks] = useState<string[]>(setup.featurePicks);
  const [busy, setBusy] = useState(false);

  async function test() {
    setBusy(true);
    setMsg("Checking…");
    try {
      const res = await fetch("/api/models", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ baseUrl: form.baseUrl, apiKey: form.apiKey }) });
      const data = (await res.json()) as { models?: string[]; error?: string };
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      setModels(data.models ?? []);
      setMsg(`Connected — ${data.models?.length ?? 0} models available.`);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Could not connect");
    } finally {
      setBusy(false);
    }
  }

  async function saveProvider() {
    setBusy(true);
    try {
      const res = await fetch("/api/providers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: PROVIDER_PRESETS[kind].label ?? kind, kind, baseUrl: form.baseUrl, apiKey: form.apiKey, model: form.model }),
      });
      if (!res.ok) throw new Error(((await res.json()) as { error?: string }).error || "Save failed");
      const created = (await res.json()) as { provider: { id: number } };
      await fetch("/api/providers", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ activeId: created.provider.id }) });
      await refreshProviders().catch(() => {});
      setStep(1);
      setMsg("");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Save failed");
    } finally {
      setBusy(false);
    }
  }

  async function finish() {
    await fetch("/api/setup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ picks, done: true }) });
    onClose();
  }

  async function testVoice() {
    const res = await fetch("/api/tts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: "Good day, sir. All systems are online." }) }).catch(() => null);
    if (res?.ok) void new Audio(URL.createObjectURL(await res.blob())).play().catch(() => {});
    else setMsg("Voice test failed — check Settings → Voice.");
  }

  return (
    <div role="dialog" aria-modal="true" aria-label={t("setup.title")} className="fixed inset-0 z-[90] flex items-center justify-center bg-black/80 p-4 backdrop-blur">
      <div className={card}>
        <div className="mb-5 flex items-center justify-between">
          <span className="font-mono text-[11px] tracking-[0.2em] opacity-60">
            {t("setup.title").toUpperCase()} · {step + 1}/3
          </span>
          <Button variant="bare" size="none" type="button" aria-label={t("setup.skip")} onClick={() => void finish()} className="opacity-60 hover:opacity-100">
            <X className="size-4" />
          </Button>
        </div>
        {step === 0 && (
          <>
            <h2 className="text-2xl font-medium">{t("setup.provider")}</h2>
            <p className="mt-1 text-sm opacity-70">Any OpenAI-compatible API works. Your key is encrypted at rest.</p>
            <Label className="mt-4 block gap-0 font-normal leading-4 select-text text-xs opacity-70">
              Provider
              <SelectMenu
                className={input}
                menuClassName="min-w-[220px] rounded-xl border border-white/20 bg-neutral-950 py-1.5 text-sm text-white shadow-xl [&_[data-highlighted]]:bg-white/10"
                value={kind}
                onChange={(v) => {
                  const k = v as ProviderKind;
                  setKind(k);
                  setForm({ ...form, baseUrl: PROVIDER_PRESETS[k].baseUrl });
                }}
              >
                {PROVIDER_KINDS.map((k) => (
                  <Option key={k} value={k}>
                    {PROVIDER_PRESETS[k].label ?? k}
                  </Option>
                ))}
              </SelectMenu>
            </Label>
            <Label className="mt-3 block gap-0 font-normal leading-4 select-text text-xs opacity-70">
              Base URL
              <Input variant="bare" className={input} value={form.baseUrl} onChange={(e) => setForm({ ...form, baseUrl: e.target.value })} />
            </Label>
            <Label className="mt-3 block gap-0 font-normal leading-4 select-text text-xs opacity-70">
              API key
              <Input variant="bare" className={input} type="password" value={form.apiKey} onChange={(e) => setForm({ ...form, apiKey: e.target.value })} />
            </Label>
            {models.length > 0 && (
              <Label className="mt-3 block gap-0 font-normal leading-4 select-text text-xs opacity-70">
                Model
                <SelectMenu
                  className={input}
                  menuClassName="min-w-[220px] rounded-xl border border-white/20 bg-neutral-950 py-1.5 text-sm text-white shadow-xl [&_[data-highlighted]]:bg-white/10"
                  value={form.model}
                  onChange={(v) => setForm({ ...form, model: v })}
                >
                  <Option value="">Pick a model…</Option>
                  {models.map((m) => (
                    <Option key={m} value={m}>
                      {m}
                    </Option>
                  ))}
                </SelectMenu>
              </Label>
            )}
            {msg && <p className="mt-3 text-sm opacity-80">{msg}</p>}
            <div className="mt-5 flex gap-2">
              <Button variant="bare" size="none" type="button" className={ghost} disabled={busy || !form.baseUrl} onClick={() => void test()}>
                Test
              </Button>
              <Button variant="bare" size="none" type="button" className={btn} disabled={busy || !form.model} onClick={() => void saveProvider()}>
                Continue
              </Button>
            </div>
          </>
        )}
        {step === 1 && (
          <>
            <h2 className="text-2xl font-medium">{t("setup.picks")}</h2>
            <div className="mt-4 grid grid-cols-2 gap-2">
              {PICKS.map(([id, label]) => {
                const on = picks.includes(id);
                return (
                  <Button
                    variant="bare"
                    size="none"
                    key={id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setPicks(on ? picks.filter((p) => p !== id) : [...picks, id])}
                    className={`rounded-xl border px-3 py-3 text-left text-sm ${on ? "border-white bg-white/10" : "border-white/15"}`}
                  >
                    {label}
                  </Button>
                );
              })}
            </div>
            <div className="mt-5 flex gap-2">
              <Button variant="bare" size="none" type="button" className={btn} onClick={() => setStep(2)}>
                Continue
              </Button>
            </div>
          </>
        )}
        {step === 2 && (
          <>
            <h2 className="text-2xl font-medium">{t("setup.voice")}</h2>
            <p className="mt-1 text-sm opacity-70">JARVIS speaks every reply. Change the voice any time in Settings.</p>
            {msg && <p className="mt-3 text-sm opacity-80">{msg}</p>}
            <div className="mt-5 flex gap-2">
              <Button variant="bare" size="none" type="button" className={ghost} onClick={() => void testVoice()}>
                ▶ Play
              </Button>
              <Button variant="bare" size="none" type="button" className={btn} onClick={() => void finish()}>
                {t("setup.done")}
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/** Progress checklist card for the home/data views. */
export function Checklist({ setup, onOpenWizard }: { setup: Setup; onOpenWizard?: () => void }) {
  const [hidden, setHidden] = useState(false);
  if (hidden || setup.progress >= 100) return null;
  return (
    <div className="rounded-2xl border border-current/15 p-4 text-sm">
      <div className="mb-2 flex items-center justify-between">
        <strong>Getting started · {setup.progress}%</strong>
        <Button variant="bare" size="none" type="button" aria-label="Hide checklist" onClick={() => setHidden(true)} className="opacity-60">
          <X className="size-4" />
        </Button>
      </div>
      <div className="mb-3 h-1 overflow-hidden rounded-full bg-current/10">
        <div className="h-full bg-current/60" style={{ width: `${setup.progress}%` }} />
      </div>
      <ul className="flex flex-col gap-1.5">
        {setup.checklist.map((c) => (
          <li key={c.id} className={`flex items-center gap-2 ${c.done ? "opacity-50 line-through" : ""}`}>
            {c.done ? <CheckCircle2 className="size-4" /> : <Circle className="size-4" />}
            {c.label}
          </li>
        ))}
      </ul>
      {onOpenWizard && (
        <Button variant="bare" size="none" type="button" onClick={onOpenWizard} className="mt-3 text-xs underline opacity-70">
          Run setup again
        </Button>
      )}
    </div>
  );
}

const TILES: Array<[string, string]> = [
  ["🎙️ Voice", "Tap the mic and talk. Hands-free mode reopens the mic after each reply."],
  ["🧠 Memory", "Say “remember that…” — JARVIS recalls it in every chat."],
  ["📁 Projects", "Give a set of chats their own instructions and documents."],
  ["🎭 Personas", "Different personalities with their own voice and memory."],
  ["🔎 Deep research", "Switch to Research mode for multi-step cited answers."],
  ["✍️ Writing", "Improve, shorten or translate text — or share text into JARVIS."],
  ["🎨 Images", "Ask for an image; open the gallery to restyle or download."],
  ["📱 Devices", "Pair your phone with a QR code and send clipboard between devices."],
  ["⏰ Automations", "Reminders, scheduled briefings and webhook-triggered rules."],
  ["🔌 MCP", "Connect MCP servers to give JARVIS new tools."],
];

/** Guide: feature tiles + "Ask" answered from the user guide. */
export function GuideButton() {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [a, setA] = useState("");
  const [busy, setBusy] = useState(false);
  async function ask(e: React.FormEvent) {
    e.preventDefault();
    if (!q.trim()) return;
    setBusy(true);
    setA("");
    const res = await fetch("/api/guide", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: q }) }).catch(() => null);
    const data = res ? ((await res.json().catch(() => ({}))) as { answer?: string; error?: string }) : { error: "offline" };
    setA(data.answer ?? data.error ?? "No answer");
    setBusy(false);
  }
  return (
    <>
      <Button variant="bare" size="none" type="button" aria-label={t("guide.title")} data-tip={t("guide.title")} onClick={() => setOpen(true)} className="inline-flex size-8 items-center justify-center rounded-full opacity-70 hover:opacity-100">
        <HelpCircle className="size-4" />
      </Button>
      {open && (
        <div role="dialog" aria-modal="true" aria-label={t("guide.title")} className="fixed inset-0 z-[85] flex items-center justify-center bg-black/80 p-4" onClick={() => setOpen(false)}>
          <div className={`${card} max-h-[85vh] max-w-2xl overflow-auto`} onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-2xl font-medium">{t("guide.title")}</h2>
              <Button variant="bare" size="none" type="button" aria-label="Close" onClick={() => setOpen(false)}>
                <X className="size-4" />
              </Button>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {TILES.map(([title, body]) => (
                <div key={title} className="rounded-xl border border-white/10 p-3">
                  <strong className="text-sm">{title}</strong>
                  <p className="mt-1 text-xs opacity-70">{body}</p>
                </div>
              ))}
            </div>
            <form onSubmit={ask} className="mt-5 flex gap-2">
              <Input variant="bare" className={input} placeholder={t("guide.ask")} value={q} onChange={(e) => setQ(e.target.value)} />
              <Button variant="bare" size="none" type="submit" className={btn} disabled={busy}>
                {busy ? "…" : "Ask"}
              </Button>
            </form>
            {a && <p className="mt-3 text-sm whitespace-pre-wrap opacity-85">{a}</p>}
          </div>
        </div>
      )}
    </>
  );
}

/** Share-target landing: /os?shared=<inboxId> → Improve / Ask / Save note. */
export function SharedSheet({ onAsk, onImprove }: { onAsk: (text: string) => void; onImprove: (text: string) => void }) {
  const [item, setItem] = useState<{ id: number; content: string; name: string; kind: string } | null>(null);
  const [msg, setMsg] = useState("");
  useEffect(() => {
    const url = new URL(window.location.href);
    const id = url.searchParams.get("shared");
    if (!id) return;
    url.searchParams.delete("shared");
    window.history.replaceState(null, "", url.toString());
    // eslint-disable-next-line react-hooks/set-state-in-effect -- mount-time fetch / external sync
    if (id === "error") return setMsg("Could not receive the shared item.");
    fetch("/api/inbox")
      .then((r) => r.json())
      .then((d: { items: Array<{ id: number; content: string; name: string; kind: string }> }) => setItem(d.items.find((i) => i.id === Number(id)) ?? null))
      .catch(() => {});
  }, []);
  if (!item && !msg) return null;
  const text = item?.content || item?.name || "";
  const close = () => {
    setItem(null);
    setMsg("");
  };
  return (
    <div role="dialog" aria-modal="true" className="fixed inset-x-0 bottom-0 z-[80] flex justify-center p-4 pb-[calc(16px+env(safe-area-inset-bottom))]">
      <div className={card}>
        {msg ? (
          <p>{msg}</p>
        ) : (
          <>
            <span className="font-mono text-[11px] tracking-[0.2em] opacity-60">SHARED TO JARVIS</span>
            <p className="mt-2 line-clamp-4 text-sm whitespace-pre-wrap">{text}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button variant="bare" size="none" type="button" className={btn} onClick={() => (onImprove(text), close())}>
                Improve
              </Button>
              <Button variant="bare" size="none" type="button" className={ghost} onClick={() => (onAsk(text), close())}>
                Ask JARVIS
              </Button>
              <Button
                variant="bare"
                size="none"
                type="button"
                className={ghost}
                onClick={() =>
                  void fetch("/api/data/notes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: text.slice(0, 60) || "Shared", body: text }) }).then(() =>
                    setMsg("Saved as a note."),
                  )
                }
              >
                Save note
              </Button>
              <Button variant="bare" size="none" type="button" className={ghost} onClick={close}>
                Close
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
