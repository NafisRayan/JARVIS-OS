"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useOsView } from "@/components/os/hooks/useOsView";
import { useCloseOnLeave } from "@/hooks/useCloseOnLeave";
import { CheckField, Field, Hint, IconButton, SectionCard, Status, SubHeading } from "@/components/shared/kit";
import { Option, SelectMenu } from "@/components/shared/select-menu";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { CheckCircle2, Circle, HelpCircle, Play, X } from "lucide-react";
import { cn } from "@/lib/cn";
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

/** /os keeps the chat view mounted but hidden behind the other views. Dialogs
 * are portalled out of that hidden pane, so they must check it themselves. */
function useChatVisible() {
  const pathname = usePathname() ?? "";
  const [view] = useOsView();
  return !pathname.startsWith("/os") || view === "chat";
}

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
  const visible = useChatVisible();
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

  const titles = [t("setup.provider"), t("setup.picks"), t("setup.voice")];
  const descriptions = [
    "Any OpenAI-compatible API works. Your key is encrypted at rest.",
    "Pick as many as you like.",
    "JARVIS speaks every reply. Change the voice any time in Settings.",
  ];

  return (
    // No onOpenChange on purpose: Escape or a stray outside click must not
    // throw away a half-typed key. The only way out is Skip or Done.
    <Dialog open={visible}>
      <DialogContent showCloseButton={false} className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <Hint>
            {t("setup.title")} · {step + 1}/3
          </Hint>
          <DialogTitle>{titles[step]}</DialogTitle>
          <DialogDescription>{descriptions[step]}</DialogDescription>
        </DialogHeader>
        {step === 0 && (
          <>
            <Field label="Provider">
              {(id) => (
                <SelectMenu
                  id={id}
                  className="w-full"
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
              )}
            </Field>
            <Field label="Base URL">
              {(id) => <Input id={id} value={form.baseUrl} onChange={(e) => setForm({ ...form, baseUrl: e.target.value })} />}
            </Field>
            <Field label="API key">
              {(id) => <Input id={id} type="password" value={form.apiKey} onChange={(e) => setForm({ ...form, apiKey: e.target.value })} />}
            </Field>
            {models.length > 0 && (
              <Field label="Model">
                {(id) => (
                  <SelectMenu id={id} className="w-full" value={form.model} onChange={(v) => setForm({ ...form, model: v })}>
                    {/* One flat array: SelectMenu does not read nested children. */}
                    {["", ...models].map((m) => (
                      <Option key={m} value={m}>
                        {m || "Pick a model…"}
                      </Option>
                    ))}
                  </SelectMenu>
                )}
              </Field>
            )}
          </>
        )}
        {step === 1 && (
          <div className="grid gap-3 sm:grid-cols-2">
            {PICKS.map(([id, label]) => (
              <CheckField
                key={id}
                label={label}
                checked={picks.includes(id)}
                onCheckedChange={(on) => setPicks(on ? [...picks, id] : picks.filter((p) => p !== id))}
              />
            ))}
          </div>
        )}
        <Status>{msg}</Status>
        <DialogFooter>
          {step < 2 && (
            <Button variant="ghost" className="sm:mr-auto" onClick={() => void finish()}>
              {t("setup.skip")}
            </Button>
          )}
          {step === 0 && (
            <>
              <Button variant="outline" disabled={busy || !form.baseUrl} onClick={() => void test()}>
                Test
              </Button>
              <Button disabled={busy || !form.model} onClick={() => void saveProvider()}>
                Continue
              </Button>
            </>
          )}
          {step === 1 && <Button onClick={() => setStep(2)}>Continue</Button>}
          {step === 2 && (
            <>
              <Button variant="outline" onClick={() => void testVoice()}>
                <Play aria-hidden /> Play
              </Button>
              <Button onClick={() => void finish()}>{t("setup.done")}</Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Progress checklist card for the home/data views. */
export function Checklist({ setup, onOpenWizard }: { setup: Setup; onOpenWizard?: () => void }) {
  const [hidden, setHidden] = useState(false);
  if (hidden || setup.progress >= 100) return null;
  return (
    <SectionCard
      title="Getting started"
      description={`${setup.progress}% complete`}
      action={
        <IconButton label="Hide checklist" size="icon-sm" onClick={() => setHidden(true)}>
          <X aria-hidden />
        </IconButton>
      }
    >
      <Progress aria-label="Setup progress" value={setup.progress} />
      <ul className="grid gap-2 text-sm">
        {setup.checklist.map((c) => (
          <li key={c.id} className={cn("flex items-center gap-2", c.done && "text-muted-foreground line-through")}>
            {c.done ? <CheckCircle2 className="size-4 shrink-0" role="img" aria-label="Done" /> : <Circle className="size-4 shrink-0" role="img" aria-label="To do" />}
            {c.label}
          </li>
        ))}
      </ul>
      {onOpenWizard && (
        <Button variant="outline" size="sm" className="self-start" onClick={onOpenWizard}>
          Run setup again
        </Button>
      )}
    </SectionCard>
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
  useCloseOnLeave(open, () => setOpen(false));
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
      <IconButton label={t("guide.title")} size="icon-sm" onClick={() => setOpen(true)}>
        <HelpCircle aria-hidden />
      </IconButton>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent aria-describedby={undefined} className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{t("guide.title")}</DialogTitle>
          </DialogHeader>
          <ul className="grid gap-4 sm:grid-cols-2">
            {TILES.map(([title, body]) => (
              <li key={title} className="grid content-start gap-1">
                <SubHeading>{title}</SubHeading>
                <Hint>{body}</Hint>
              </li>
            ))}
          </ul>
          <form onSubmit={ask} className="flex gap-2">
            <Input className="flex-1" aria-label={t("guide.ask")} placeholder={t("guide.ask")} value={q} onChange={(e) => setQ(e.target.value)} />
            <Button type="submit" disabled={busy}>
              {busy && <Spinner />} Ask
            </Button>
          </form>
          {a && (
            <p role="status" className="text-sm break-words whitespace-pre-wrap">
              {a}
            </p>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Share-target landing: /os?shared=<inboxId> → Improve / Ask / Save note. */
export function SharedSheet({ onAsk, onImprove }: { onAsk: (text: string) => void; onImprove: (text: string) => void }) {
  const visible = useChatVisible();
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
    // No onOpenChange on purpose: the shared item is only reachable once, so
    // Escape or an outside click must not drop it.
    <Dialog open={visible}>
      <DialogContent showCloseButton={false} aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>Shared to JARVIS</DialogTitle>
        </DialogHeader>
        {msg ? <Status>{msg}</Status> : <p className="line-clamp-4 text-sm break-words whitespace-pre-wrap">{text}</p>}
        <DialogFooter>
          <Button variant="ghost" className="sm:mr-auto" onClick={close}>
            Close
          </Button>
          {!msg && (
            <>
              <Button
                variant="outline"
                onClick={() =>
                  void fetch("/api/data/notes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: text.slice(0, 60) || "Shared", body: text }) }).then(() =>
                    setMsg("Saved as a note."),
                  )
                }
              >
                Save note
              </Button>
              <Button variant="outline" onClick={() => (onAsk(text), close())}>
                Ask JARVIS
              </Button>
              <Button onClick={() => (onImprove(text), close())}>Improve</Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
