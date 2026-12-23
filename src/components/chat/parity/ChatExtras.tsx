"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Option, SelectMenu } from "./ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { UIMessage } from "ai";
import { Brain, Camera, ChevronLeft, ChevronRight, Copy, FileText, Pencil, RefreshCw, Share2, SlidersHorizontal, StickyNote, Trash2, Volume2, X } from "lucide-react";
import { formatMeta, type GenMeta } from "@/lib/gen-meta";
import { renderShareCard, shareOrDownload } from "@/lib/share-card";
import { shortcutFor } from "@/lib/shortcuts";
import { TIPS, type Advice } from "@/lib/advice";
import { useT } from "@/lib/i18n";
import { setChatContext, useChatContext } from "./chat-store";
import { refreshProviders } from "../providers-store";

type Meta = { gen?: GenMeta; personaName?: string | null; versions?: Array<{ parts: UIMessage["parts"]; metadata?: unknown }>; versionIndex?: number };
const metaOf = (m: UIMessage) => (m.metadata ?? {}) as Meta;

const chip =
  "inline-flex items-center gap-1 rounded-full border border-current/20 px-2.5 py-1.5 text-[11px] opacity-80 transition-opacity hover:opacity-100 disabled:opacity-30";
// 28px on pointer devices (dense desktop rows); 40px on touch where these
// are the primary per-message controls.
const iconBtn = "inline-flex size-10 items-center justify-center rounded-full opacity-60 transition-opacity hover:opacity-100 disabled:opacity-25 sm:size-7";

/* ---------------- 2.3 Thinking ---------------- */
export function ThinkingBlock({ message, streaming }: { message: UIMessage; streaming?: boolean }) {
  const t = useT();
  const parts = message.parts.filter((p): p is { type: "reasoning"; text: string } => p.type === "reasoning");
  const [open, setOpen] = useState(false);
  const text = parts.map((p) => p.text).join("\n").trim();
  if (!text) return null;
  const meta = metaOf(message).gen;
  const secs = meta ? Math.max(0.1, meta.ttftMs / 1000).toFixed(1) : null;
  return (
    <div className="mb-2 text-[13px]">
      <Button variant="bare" size="none" type="button" onClick={() => setOpen((o) => !o)} className={chip} aria-expanded={open}>
        <Brain className="size-3.5" aria-hidden />
        {streaming && !meta ? t("thinking.live") : t("thinking.label", { s: secs ?? "?" })}
      </Button>
      {open && <p className="mt-2 border-l-2 border-current/20 pl-3 whitespace-pre-wrap opacity-60">{text}</p>}
    </div>
  );
}

/* ---------------- 2.2 Generation meta ---------------- */
export function GenerationMetaLine({ message }: { message: UIMessage }) {
  const m = metaOf(message);
  if (!m.gen) return null;
  return (
    <p className="mt-1.5 font-mono text-[10.5px] tracking-wide opacity-45">
      {m.personaName ? `${m.personaName} · ` : ""}
      {formatMeta(m.gen)}
    </p>
  );
}

/* ---------------- 2.4 Versions ---------------- */
export function VersionSwitcher({ message, onSelect }: { message: UIMessage; onSelect: (i: number) => void }) {
  const m = metaOf(message);
  const n = m.versions?.length ?? 0;
  if (n < 2) return null;
  const i = m.versionIndex ?? n - 1;
  return (
    <span className="inline-flex items-center gap-0.5 font-mono text-[11px] opacity-70">
      <Button variant="bare" size="none" type="button" aria-label="Previous version" className={iconBtn} disabled={i === 0} onClick={() => onSelect(i - 1)}>
        <ChevronLeft className="size-3.5" />
      </Button>
      {i + 1}/{n}
      <Button variant="bare" size="none" type="button" aria-label="Next version" className={iconBtn} disabled={i >= n - 1} onClick={() => onSelect(i + 1)}>
        <ChevronRight className="size-3.5" />
      </Button>
    </span>
  );
}

/** Apply a version pick to the transcript (the selected version is what later turns see). */
export function selectVersion(messages: UIMessage[], id: string, i: number): UIMessage[] {
  return messages.map((m) => {
    if (m.id !== id) return m;
    const meta = metaOf(m);
    const v = meta.versions?.[i];
    if (!v) return m;
    return { ...m, parts: v.parts, metadata: { ...(v.metadata as object), versions: meta.versions, versionIndex: i } };
  });
}

/** After a regenerate finishes, carry the old answer(s) onto the new one as versions. */
export function attachVersions(messages: UIMessage[], previous: UIMessage): UIMessage[] {
  const last = messages[messages.length - 1];
  if (!last || last.role !== "assistant" || last.id === previous.id) return messages;
  const pm = metaOf(previous);
  const prior = pm.versions?.length ? pm.versions : [{ parts: previous.parts, metadata: { gen: pm.gen, personaName: pm.personaName } }];
  const lm = metaOf(last);
  const versions = [...prior, { parts: last.parts, metadata: { gen: lm.gen, personaName: lm.personaName } }];
  return [...messages.slice(0, -1), { ...last, metadata: { ...lm, versions, versionIndex: versions.length - 1 } }];
}

export function useVersions(opts: {
  messages: UIMessage[];
  setMessages: (m: UIMessage[]) => void;
  regenerate: (o?: { messageId?: string }) => unknown;
  streaming: boolean;
}) {
  const pending = useRef<UIMessage | null>(null);
  const wasStreaming = useRef(false);
  const { messages, setMessages, regenerate, streaming } = opts;
  useEffect(() => {
    if (wasStreaming.current && !streaming && pending.current) {
      setMessages(attachVersions(messages, pending.current));
      pending.current = null;
    }
    wasStreaming.current = streaming;
  }, [streaming, messages, setMessages]);
  const regen = useCallback(
    (id?: string) => {
      if (streaming) return;
      const target = id ? messages.find((m) => m.id === id) : [...messages].reverse().find((m) => m.role === "assistant");
      if (target) pending.current = target;
      void regenerate(target ? { messageId: target.id } : undefined);
    },
    [messages, regenerate, streaming],
  );
  const select = useCallback((id: string, i: number) => setMessages(selectVersion(messages, id, i)), [messages, setMessages]);
  return { regenerate: regen, select };
}

/* ---------------- 4.5 Approvals ---------------- */
type ApprovalPart = {
  type: string;
  toolCallId: string;
  state: string;
  input?: Record<string, unknown>;
  approval?: { id: string; approved?: boolean; isAutomatic?: boolean };
};

export const APPROVAL_TTL_MS = 30 * 60_000;

/** True when a pending approval is too old to act on (expired cards never run). */
export function approvalExpired(message: UIMessage, now = Date.now()): boolean {
  const meta = message.metadata as { approvalAt?: number; createdAt?: number } | undefined;
  // Server-stamped createdAt wins (survives reloads); approvalAt is the client fallback.
  const created = Number(meta?.createdAt ?? meta?.approvalAt ?? 0);
  return created > 0 && now - created > APPROVAL_TTL_MS;
}

export function ApprovalCards({
  message,
  isLast,
  respond,
}: {
  message: UIMessage;
  isLast: boolean;
  respond: (r: { id: string; approved: boolean; reason?: string }) => void;
}) {
  const t = useT();
  const parts = (message.parts as unknown as ApprovalPart[]).filter(
    (p) => (p.type.startsWith("tool-") || p.type === "dynamic-tool") && p.approval && !p.approval.isAutomatic,
  );
  if (!parts.length) return null;
  const expired = !isLast || approvalExpired(message);
  return (
    <div className="my-2 flex flex-col gap-2">
      {parts.map((p) => {
        const name = p.type === "dynamic-tool" ? "tool" : p.type.slice(5);
        const pending = p.state === "approval-requested";
        return (
          <div key={p.toolCallId} className="rounded-xl border border-amber-400/40 bg-amber-400/5 p-3 text-[13px]">
            <div className="mb-2 font-mono text-[11px] tracking-wider text-amber-300 uppercase">
              {t("approval.title")} · {name.replaceAll("_", " ")}
            </div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
              {Object.entries(p.input ?? {}).map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="opacity-60">{k}</dt>
                  <dd className="break-words whitespace-pre-wrap">{typeof v === "string" ? v : JSON.stringify(v)}</dd>
                </div>
              ))}
            </dl>
            {pending && !expired && (
              <div className="mt-3 flex gap-2">
                <Button variant="bare" size="none" type="button" className="rounded-full bg-amber-300 px-4 py-1.5 font-medium text-black" onClick={() => respond({ id: p.approval!.id, approved: true })}>
                  {t("approval.approve")}
                </Button>
                <Button
                  variant="bare"
                  size="none"
                  type="button"
                  className="rounded-full border border-current/30 px-4 py-1.5"
                  onClick={() => respond({ id: p.approval!.id, approved: false, reason: "User declined" })}
                >
                  {t("approval.deny")}
                </Button>
              </div>
            )}
            {pending && expired && <p className="mt-2 opacity-60">{t("approval.expired")}</p>}
            {!pending && p.approval?.approved !== undefined && (
              <p className="mt-2 opacity-60">{p.approval.approved ? t("approval.approved") : t("approval.denied")}</p>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Stamp pending approvals with a time so they can expire (30 min). */
export function stampApprovals(messages: UIMessage[]): UIMessage[] | null {
  let changed = false;
  const out = messages.map((m) => {
    if (m.role !== "assistant") return m;
    const has = (m.parts as unknown as ApprovalPart[]).some((p) => p.state === "approval-requested");
    const meta = (m.metadata ?? {}) as { approvalAt?: number };
    if (has && !meta.approvalAt) {
      changed = true;
      return { ...m, metadata: { ...meta, approvalAt: Date.now() } };
    }
    return m;
  });
  return changed ? out : null;
}

/* ---------------- Message actions ---------------- */
export function MessageActions({
  message,
  question,
  streaming,
  onRegenerate,
  onEdit,
  onDelete,
  onReadAloud,
  onSelectVersion,
}: {
  message: UIMessage;
  question?: string;
  streaming: boolean;
  onRegenerate?: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  onReadAloud?: () => void;
  onSelectVersion?: (i: number) => void;
}) {
  const t = useT();
  const [note, setNote] = useState("");
  const text = message.parts
    .filter((p): p is { type: "text"; text: string } => p.type === "text")
    .map((p) => p.text)
    .join("\n")
    .trim();
  const isAssistant = message.role === "assistant";

  async function saveNote() {
    const res = await fetch("/api/data/notes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: (question || text).slice(0, 80) || "Note", body: text }),
    });
    setNote(res.ok ? "Saved" : "Failed");
    setTimeout(() => setNote(""), 2000);
  }

  return (
    <div className="mt-1 flex flex-wrap items-center gap-0.5 opacity-70">
      {onSelectVersion && <VersionSwitcher message={message} onSelect={onSelectVersion} />}
      <Button variant="bare" size="none" type="button" className={iconBtn} data-tip={t("action.copy")} aria-label={t("action.copy")} onClick={() => void navigator.clipboard.writeText(text)}>
        <Copy className="size-3.5" />
      </Button>
      {isAssistant && onReadAloud && (
        <Button variant="bare" size="none" type="button" className={iconBtn} data-tip={t("action.readAloud")} aria-label={t("action.readAloud")} onClick={onReadAloud}>
          <Volume2 className="size-3.5" />
        </Button>
      )}
      {isAssistant && onRegenerate && (
        <Button variant="bare" size="none" type="button" className={iconBtn} disabled={streaming} data-tip={t("action.regenerate")} aria-label={t("action.regenerate")} onClick={onRegenerate}>
          <RefreshCw className="size-3.5" />
        </Button>
      )}
      {!isAssistant && onEdit && (
        <Button variant="bare" size="none" type="button" className={iconBtn} disabled={streaming} data-tip={t("action.edit")} aria-label={t("action.edit")} onClick={onEdit}>
          <Pencil className="size-3.5" />
        </Button>
      )}
      {isAssistant && text && (
        <Button
          variant="bare"
          size="none"
          type="button"
          className={iconBtn}
          data-tip={t("action.share")}
          aria-label={t("action.share")}
          onClick={() => void renderShareCard(question ?? "", text).then((b) => shareOrDownload(b, "jarvis-reply.png"))}
        >
          <Share2 className="size-3.5" />
        </Button>
      )}
      {isAssistant && text && (
        <Button variant="bare" size="none" type="button" className={iconBtn} data-tip={t("action.saveNote")} aria-label={t("action.saveNote")} onClick={() => void saveNote()}>
          <StickyNote className="size-3.5" />
        </Button>
      )}
      {onDelete && (
        <Button variant="bare" size="none" type="button" className={iconBtn} disabled={streaming} data-tip={t("action.delete")} aria-label={t("action.delete")} onClick={onDelete}>
          <Trash2 className="size-3.5" />
        </Button>
      )}
      {note && <span className="text-[11px]">{note}</span>}
    </div>
  );
}

/* ---------------- 3.x Context picker (project + persona) ---------------- */
type Lite = { id: number; name: string; avatar?: string };

export function ContextPicker({ className }: { className?: string }) {
  const t = useT();
  const ctx = useChatContext();
  const [projects, setProjects] = useState<Lite[]>([]);
  const [personas, setPersonas] = useState<Lite[]>([]);
  useEffect(() => {
    const load = () => {
      fetch("/api/projects").then((r) => (r.ok ? r.json() : { projects: [] })).then((d) => setProjects(d.projects ?? [])).catch(() => {});
      fetch("/api/personas").then((r) => (r.ok ? r.json() : { personas: [] })).then((d) => setPersonas(d.personas ?? [])).catch(() => {});
    };
    load();
    window.addEventListener("focus", load);
    return () => window.removeEventListener("focus", load);
  }, []);
  if (!projects.length && !personas.length) return null;
  const sel = "max-w-[9.5rem] truncate rounded-full border border-current/20 bg-transparent px-2.5 py-1 text-[11px] outline-none";
  const selMenu =
    "min-w-[190px] rounded-xl border border-white/15 bg-neutral-900 py-1.5 text-[11px] text-white shadow-xl [&_[data-highlighted]]:bg-white/10 [&_[aria-selected=true]]:font-semibold";
  return (
    <span className={`inline-flex items-center gap-1.5 ${className ?? ""}`}>
      {projects.length > 0 && (
        <SelectMenu
          aria-label={t("chat.project")}
          className={sel}
          menuClassName={selMenu}
          value={ctx.projectId ? String(ctx.projectId) : ""}
          onChange={(v) => setChatContext({ projectId: v ? Number(v) : null })}
        >
          <Option value="">{t("chat.noProject")}</Option>
          {projects.map((p) => (
            <Option key={p.id} value={String(p.id)}>
              {p.name}
            </Option>
          ))}
        </SelectMenu>
      )}
      {personas.length > 0 && (
        <SelectMenu
          aria-label={t("chat.persona")}
          className={sel}
          menuClassName={selMenu}
          value={ctx.personaId ? String(ctx.personaId) : ""}
          onChange={(v) => setChatContext({ personaId: v ? Number(v) : null })}
        >
          <Option value="">JARVIS</Option>
          {personas.map((p) => (
            <Option key={p.id} value={String(p.id)}>
              {(p.avatar ? `${p.avatar} ` : "") + p.name}
            </Option>
          ))}
        </SelectMenu>
      )}
    </span>
  );
}

/* ---------------- 2.1 Generation params ---------------- */
type Params = { temperature?: number; topP?: number; maxOutputTokens?: number };

export function GenerationParamsButton() {
  const [open, setOpen] = useState(false);
  const [p, setP] = useState<Params>({});
  const [active, setActive] = useState<{ id: number | null } | null>(null);
  useEffect(() => {
    if (!open) return;
    fetch("/api/providers")
      .then((r) => r.json())
      .then((d: { activeId: number | null; providers: Array<{ id: number; params?: Params }> }) => {
        setActive({ id: d.activeId });
        setP(d.providers.find((x) => x.id === d.activeId)?.params ?? {});
      })
      .catch(() => {});
  }, [open]);
  async function save(next: Params) {
    setP(next);
    if (active?.id) {
      await fetch("/api/providers", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: active.id, params: next }) });
    }
  }
  const slider = (label: string, key: keyof Params, min: number, max: number, step: number, def: number) => (
    <Label className="block gap-0 text-[12px] leading-[inherit] font-normal select-text">
      <span className="flex justify-between opacity-70">
        <span>{label}</span>
        <span className="font-mono">{p[key] ?? "default"}</span>
      </span>
      <Input variant="bare" type="range" min={min} max={max} step={step} value={p[key] ?? def} onChange={(e) => void save({ ...p, [key]: Number(e.target.value) })} className="w-full" />
    </Label>
  );
  return (
    <span className="relative inline-flex">
      <Button variant="bare" size="none" type="button" className={iconBtn} aria-label="Generation settings" data-tip="Generation settings" onClick={() => setOpen((o) => !o)}>
        <SlidersHorizontal className="size-4" />
      </Button>
      {open && (
        // Fixed-viewport clamp: the trigger can sit at the screen's left edge
        // (basic composer tools slot), where right-0 anchoring pushed the
        // panel off-screen.
        <div className="fixed bottom-20 left-1/2 z-40 w-[min(20rem,calc(100vw-16px))] -translate-x-1/2 rounded-xl border border-white/15 bg-neutral-900 p-3 text-white shadow-xl">
          {active?.id ? (
            <div className="flex flex-col gap-3">
              {slider("Temperature", "temperature", 0, 2, 0.05, 0.7)}
              {slider("Top-p", "topP", 0, 1, 0.05, 1)}
              {slider("Max output tokens", "maxOutputTokens", 64, 8192, 64, 2048)}
              <Button variant="bare" size="none" type="button" className={chip} onClick={() => void save({})}>
                Reset to defaults
              </Button>
            </div>
          ) : (
            <p className="text-[12px] opacity-70">Add a provider profile in Settings to tune generation.</p>
          )}
        </div>
      )}
    </span>
  );
}

/* ---------------- 5.4 Attachments + camera ---------------- */
export type Attachment = { name: string; block: string; truncated: boolean };
const ACCEPT = ".pdf,.txt,.md,.json,.csv,.tsv,.xml,.yaml,.yml,.log,.html,.css,.js,.jsx,.ts,.tsx,.py,.go,.rs,.java,.kt,.c,.cpp,.h,.cs,.php,.sh,.sql,.swift,.rb";

export function AttachButtons({ onFile, onPhoto, disabled }: { onFile: (a: Attachment) => void; onPhoto?: (dataUrl: string) => void; disabled?: boolean }) {
  const t = useT();
  const [err, setErr] = useState("");
  async function upload(file: File) {
    setErr("");
    const form = new FormData();
    form.append("file", file);
    try {
      const res = await fetch("/api/attachments", { method: "POST", body: form });
      const data = (await res.json()) as Attachment & { error?: string };
      if (!res.ok) throw new Error(data.error || "Attach failed");
      onFile(data);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Attach failed");
    }
  }
  function photo(file: File) {
    const r = new FileReader();
    r.onload = () => typeof r.result === "string" && onPhoto?.(r.result);
    r.readAsDataURL(file);
  }
  return (
    <span className="inline-flex items-center">
      <Label className={`${iconBtn} cursor-pointer gap-0 font-normal leading-[inherit] select-text text-[length:inherit]`} data-tip={t("attach.file")} aria-label={t("attach.file")}>
        <FileText className="size-4" />
        <Input variant="bare" type="file" accept={ACCEPT} className="hidden" disabled={disabled} onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} />
      </Label>
      {onPhoto && (
        <Label className={`${iconBtn} cursor-pointer gap-0 font-normal leading-[inherit] select-text text-[length:inherit]`} data-tip={t("attach.camera")} aria-label={t("attach.camera")}>
          <Camera className="size-4" />
          <Input variant="bare" type="file" accept="image/*" capture="environment" className="hidden" disabled={disabled} onChange={(e) => e.target.files?.[0] && photo(e.target.files[0])} />
        </Label>
      )}
      {err && <span role="alert" className="ml-1 text-[11px] text-red-400">{err}</span>}
    </span>
  );
}

export function AttachmentChips({ items, onRemove }: { items: Attachment[]; onRemove: (i: number) => void }) {
  if (!items.length) return null;
  return (
    <div className="mb-2 flex flex-wrap gap-1.5">
      {items.map((a, i) => (
        <span key={`${a.name}${i}`} className={chip}>
          <FileText className="size-3" aria-hidden />
          {a.name}
          {a.truncated ? " (trimmed)" : ""}
          <Button variant="bare" size="none" type="button" aria-label={`Remove ${a.name}`} onClick={() => onRemove(i)}>
            <X className="size-3" />
          </Button>
        </span>
      ))}
    </div>
  );
}

/** Message text parts that are attachment blocks render as chips, not prose. */
export function isAttachmentText(text: string) {
  return text.startsWith("[Attached: ");
}
export function attachmentName(text: string) {
  return text.slice(11, text.indexOf("]"));
}

/* ---------------- 1.2 Advice card + loading tips ---------------- */
export function parseAdvice(error: string): Advice | null {
  try {
    const j = JSON.parse(error) as { advice?: Advice };
    return j.advice ?? null;
  } catch {
    return null;
  }
}

export function AdviceCard({ error, onDismiss }: { error: string; onDismiss?: () => void }) {
  const advice = parseAdvice(error);
  const [busy, setBusy] = useState(false);
  if (!advice) return null;
  async function act() {
    if (!advice?.action?.switchToProviderId) return;
    setBusy(true);
    await fetch("/api/providers", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ activeId: advice.action.switchToProviderId }) }).catch(() => {});
    await refreshProviders().catch(() => {});
    setBusy(false);
    onDismiss?.();
  }
  return (
    <div role="alert" className="my-2 rounded-xl border border-red-400/40 bg-red-400/5 p-3 text-[13px]">
      <strong className="block">{advice.title}</strong>
      <span className="opacity-75">{advice.body}</span>
      <div className="mt-2 flex gap-2">
        {advice.action?.switchToProviderId && (
          <Button variant="bare" size="none" type="button" className={chip} disabled={busy} onClick={() => void act()}>
            {advice.action.label}
          </Button>
        )}
        {onDismiss && (
          <Button variant="bare" size="none" type="button" className={chip} onClick={onDismiss}>
            Dismiss
          </Button>
        )}
      </div>
    </div>
  );
}

/** Friendly error text: JSON error bodies become their message. */
export function errorText(error: string): string {
  try {
    const j = JSON.parse(error) as { error?: string };
    return j.error ?? error;
  } catch {
    return error;
  }
}

export function LoadingTip({ waiting }: { waiting: boolean }) {
  const [tip, setTip] = useState<string | null>(null);
  useEffect(() => {
    if (!waiting) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- mount-time fetch / external sync
      setTip(null);
      return;
    }
    const t = window.setTimeout(() => setTip(TIPS[Math.floor(Math.random() * TIPS.length)]), 2000);
    return () => window.clearTimeout(t);
  }, [waiting]);
  if (!tip) return null;
  return <p className="my-2 animate-pulse text-[12px] opacity-50">{tip}</p>;
}

/* ---------------- 2.4 Queue ---------------- */
export function useSendQueue(streaming: boolean, send: (text: string) => void) {
  const [queue, setQueue] = useState<string[]>([]);
  const sendRef = useRef(send);
  useEffect(() => {
    sendRef.current = send;
  });
  useEffect(() => {
    if (streaming || !queue.length) return;
    const [next, ...rest] = queue;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- mount-time fetch / external sync
    setQueue(rest);
    sendRef.current(next);
  }, [streaming, queue]);
  const enqueue = useCallback((text: string) => {
    const t = text.trim();
    if (t) setQueue((q) => [...q, t]);
  }, []);
  return { queue, enqueue, clear: () => setQueue([]) };
}

export function QueueChips({ queue, onClear }: { queue: string[]; onClear: () => void }) {
  const t = useT();
  if (!queue.length) return null;
  return (
    <div className="mb-2 flex flex-wrap items-center gap-1.5 text-[11px] opacity-70">
      {queue.map((q, i) => (
        <span key={i} className={chip}>
          {t("chat.queued")}: {q.slice(0, 40)}
        </span>
      ))}
      <Button variant="bare" size="none" type="button" className={chip} onClick={onClear}>
        <X className="size-3" />
      </Button>
    </div>
  );
}

/* ---------------- 2.7 Shortcuts ---------------- */
export function useShortcuts(h: { onNewChat?: () => void; onFocusComposer?: () => void; onStop?: () => void; streaming: boolean }) {
  const ref = useRef(h);
  useEffect(() => {
    ref.current = h;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const a = shortcutFor(e, { inComposer: false, composerEmpty: false, streaming: ref.current.streaming });
      if (a === "new_chat" && ref.current.onNewChat) {
        e.preventDefault();
        ref.current.onNewChat();
      } else if (a === "focus_composer" && ref.current.onFocusComposer) {
        e.preventDefault();
        ref.current.onFocusComposer();
      } else if (a === "stop" && ref.current.onStop) {
        e.preventDefault();
        ref.current.onStop();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}

/** Swipe-left-to-delete on touch rows (80 px threshold). */
export function useSwipeDelete(onDelete: () => void) {
  const start = useRef<number | null>(null);
  return {
    onPointerDown: (e: React.PointerEvent) => {
      if (e.pointerType === "touch") start.current = e.clientX;
    },
    onPointerUp: (e: React.PointerEvent) => {
      if (start.current !== null && start.current - e.clientX > 80) onDelete();
      start.current = null;
    },
    onPointerCancel: () => {
      start.current = null;
    },
  };
}

export function Small({ children }: { children: ReactNode }) {
  return <span className="text-[11px] opacity-60">{children}</span>;
}
