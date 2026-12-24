"use client";

import { useCallback, useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import type { UIMessage } from "ai";
import {
  Brain,
  Camera,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Ellipsis,
  FileText,
  Paperclip,
  Pencil,
  RefreshCw,
  Share2,
  SlidersHorizontal,
  StickyNote,
  Trash2,
  Volume2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Hint, IconButton, SectionCard } from "@/components/shared/kit";
import { Option, SelectMenu } from "@/components/shared/select-menu";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Slider } from "@/components/ui/slider";
import { useCloseOnLeave } from "@/hooks/useCloseOnLeave";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/cn";
import { formatMeta, type GenMeta } from "@/lib/gen-meta";
import { renderShareCard, shareOrDownload } from "@/lib/share-card";
import { shortcutFor } from "@/lib/shortcuts";
import { TIPS, type Advice } from "@/lib/advice";
import { useT } from "@/lib/i18n";
import { setChatContext, useChatContext } from "./chat-store";
import { refreshProviders } from "../providers-store";

type Meta = { gen?: GenMeta; personaName?: string | null; versions?: Array<{ parts: UIMessage["parts"]; metadata?: unknown }>; versionIndex?: number };
const metaOf = (m: UIMessage) => (m.metadata ?? {}) as Meta;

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
    <div className="flex flex-col items-start gap-2">
      <Button variant="ghost" size="sm" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <Brain aria-hidden />
        {streaming && !meta ? t("thinking.live") : t("thinking.label", { s: secs ?? "?" })}
        <ChevronDown aria-hidden className={cn("transition-transform", open && "rotate-180")} />
      </Button>
      {open && <p className="border-l-2 pl-3 text-sm break-words whitespace-pre-wrap text-muted-foreground">{text}</p>}
    </div>
  );
}

/* ---------------- 2.2 Generation meta ---------------- */
export function GenerationMetaLine({ message }: { message: UIMessage }) {
  const m = metaOf(message);
  if (!m.gen) return null;
  return (
    <p className="text-xs text-muted-foreground">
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
    <span className="inline-flex items-center gap-0.5 text-xs text-muted-foreground tabular-nums">
      <IconButton label="Previous version" size="icon-sm" disabled={i === 0} onClick={() => onSelect(i - 1)}>
        <ChevronLeft />
      </IconButton>
      {i + 1}/{n}
      <IconButton label="Next version" size="icon-sm" disabled={i >= n - 1} onClick={() => onSelect(i + 1)}>
        <ChevronRight />
      </IconButton>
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
    <div className="flex flex-col gap-2">
      {parts.map((p) => {
        const name = p.type === "dynamic-tool" ? "tool" : p.type.slice(5);
        const pending = p.state === "approval-requested";
        return (
          <SectionCard key={p.toolCallId} title={t("approval.title")} description={name.replaceAll("_", " ")}>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
              {Object.entries(p.input ?? {}).map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-muted-foreground">{k}</dt>
                  <dd className="min-w-0 break-words whitespace-pre-wrap">{typeof v === "string" ? v : JSON.stringify(v)}</dd>
                </div>
              ))}
            </dl>
            {pending && !expired && (
              <div className="flex gap-2">
                <Button onClick={() => respond({ id: p.approval!.id, approved: true })}>{t("approval.approve")}</Button>
                <Button variant="secondary" onClick={() => respond({ id: p.approval!.id, approved: false, reason: "User declined" })}>
                  {t("approval.deny")}
                </Button>
              </div>
            )}
            {pending && expired && <Hint>{t("approval.expired")}</Hint>}
            {!pending && p.approval?.approved !== undefined && <Hint>{p.approval.approved ? t("approval.approved") : t("approval.denied")}</Hint>}
          </SectionCard>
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
  const text = message.parts
    .filter((p): p is { type: "text"; text: string } => p.type === "text")
    .map((p) => p.text)
    .join("\n")
    .trim();
  const isAssistant = message.role === "assistant";

  const [menuOpen, setMenuOpen] = useState(false);
  useCloseOnLeave(menuOpen, () => setMenuOpen(false));

  async function saveNote() {
    const res = await fetch("/api/data/notes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: (question || text).slice(0, 80) || "Note", body: text }),
    }).catch(() => null);
    if (res?.ok) toast.success("Saved to notes");
    else toast.error("Could not save the note");
  }

  const canExport = isAssistant && text !== "";
  return (
    <div className="flex flex-wrap items-center gap-0.5 text-muted-foreground">
      {onSelectVersion && <VersionSwitcher message={message} onSelect={onSelectVersion} />}
      <IconButton label={t("action.copy")} size="icon-sm" onClick={() => void navigator.clipboard.writeText(text)}>
        <Copy />
      </IconButton>
      {isAssistant && onReadAloud && (
        <IconButton label={t("action.readAloud")} size="icon-sm" onClick={onReadAloud}>
          <Volume2 />
        </IconButton>
      )}
      {isAssistant && onRegenerate && (
        <IconButton label={t("action.regenerate")} size="icon-sm" disabled={streaming} onClick={onRegenerate}>
          <RefreshCw />
        </IconButton>
      )}
      {!isAssistant && onEdit && (
        <IconButton label={t("action.edit")} size="icon-sm" disabled={streaming} onClick={onEdit}>
          <Pencil />
        </IconButton>
      )}
      {(canExport || onDelete) && (
        <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
          <DropdownMenuTrigger asChild>
            <IconButton label="More actions" size="icon-sm">
              <Ellipsis />
            </IconButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {canExport && (
              <>
                <DropdownMenuItem onSelect={() => void renderShareCard(question ?? "", text).then((b) => shareOrDownload(b, "jarvis-reply.png"))}>
                  <Share2 aria-hidden /> {t("action.share")}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void saveNote()}>
                  <StickyNote aria-hidden /> {t("action.saveNote")}
                </DropdownMenuItem>
              </>
            )}
            {onDelete && (
              <DropdownMenuItem variant="destructive" disabled={streaming} onSelect={onDelete}>
                <Trash2 aria-hidden /> {t("action.delete")}
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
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
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-2", className)}>
      {projects.length > 0 && (
        <SelectMenu
          aria-label={t("chat.project")}
          size="sm"
          className="max-w-36 min-w-0"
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
          size="sm"
          className="max-w-36 min-w-0"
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
  const [p, setP] = useState<Params>({});
  // null while loading; id null when no provider profile is active.
  const [active, setActive] = useState<{ id: number | null } | null>(null);
  function load() {
    fetch("/api/providers")
      .then((r) => r.json())
      .then((d: { activeId: number | null; providers: Array<{ id: number; params?: Params }> }) => {
        setActive({ id: d.activeId });
        setP(d.providers.find((x) => x.id === d.activeId)?.params ?? {});
      })
      .catch(() => setActive((a) => a ?? { id: null }));
  }
  const [open, setOpen] = useState(false);
  useCloseOnLeave(open, () => setOpen(false));

  async function save(next: Params) {
    setP(next);
    if (active?.id) {
      await fetch("/api/providers", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: active.id, params: next }) });
    }
  }
  const slider = (label: string, key: keyof Params, min: number, max: number, step: number, def: number) => (
    <div role="group" aria-label={label} className="grid gap-2">
      <div className="flex justify-between text-sm">
        <span>{label}</span>
        <span className="text-muted-foreground tabular-nums">{p[key] ?? "Default"}</span>
      </div>
      <Slider
        min={min}
        max={max}
        step={step}
        value={[p[key] ?? def]}
        onValueChange={([v]) => setP({ ...p, [key]: v })}
        // Save once per drag or key press, not on every step of a drag.
        onValueCommit={([v]) => void save({ ...p, [key]: v })}
      />
    </div>
  );
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) load();
      }}
    >
      <PopoverTrigger asChild>
        <IconButton label="Generation settings">
          <SlidersHorizontal />
        </IconButton>
      </PopoverTrigger>
      <PopoverContent aria-label="Generation settings">
        {active === null ? (
          <Spinner />
        ) : active.id ? (
          <div className="flex flex-col gap-4">
            {slider("Temperature", "temperature", 0, 2, 0.05, 0.7)}
            {slider("Top-p", "topP", 0, 1, 0.05, 1)}
            {slider("Max output tokens", "maxOutputTokens", 64, 8192, 64, 2048)}
            <Button variant="secondary" size="sm" onClick={() => void save({})}>
              Reset to defaults
            </Button>
          </div>
        ) : (
          <Hint>Add a provider profile in Settings to tune generation.</Hint>
        )}
      </PopoverContent>
    </Popover>
  );
}

/* ---------------- 5.4 Attachments + camera ---------------- */
export type Attachment = { name: string; block: string; truncated: boolean };
const ATTACHMENT_ACCEPT =
  ".pdf,.txt,.md,.json,.csv,.tsv,.xml,.yaml,.yml,.log,.html,.css,.js,.jsx,.ts,.tsx,.py,.go,.rs,.java,.kt,.c,.cpp,.h,.cs,.php,.sh,.sql,.swift,.rb";

export async function uploadAttachment(file: File): Promise<Attachment> {
  const form = new FormData();
  form.append("file", file);
  const res = await fetch("/api/attachments", { method: "POST", body: form });
  const data = (await res.json()) as Attachment & { error?: string };
  if (!res.ok) throw new Error(data.error || "Attach failed");
  return data;
}

function HiddenFileInput({ onFiles, ...props }: { onFiles: (files: File[]) => Promise<void> } & Pick<ComponentProps<"input">, "ref" | "accept" | "capture" | "multiple">) {
  return (
    <Input
      type="file"
      hidden
      {...props}
      onChange={(e) => {
        const el = e.target;
        const files = Array.from(el.files ?? []);
        // Reset only after `onFiles` settles: resetting first invalidates the
        // File handle in some Chromium builds.
        if (files.length) void onFiles(files).finally(() => (el.value = ""));
      }}
    />
  );
}

/** Attach button. On touch devices that can send photos it offers the camera
 * too: the Android app's file picker has no camera of its own. */
export function AttachButton({ photo, onFiles }: { photo: boolean; onFiles: (files: File[]) => Promise<void> }) {
  const t = useT();
  const fileRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  useCloseOnLeave(open, () => setOpen(false));

  return (
    <>
      <IconButton
        label="Upload image or file"
        className={photo ? "[@media(pointer:coarse)]:hidden" : undefined}
        onClick={() => fileRef.current?.click()}
      >
        <Paperclip />
      </IconButton>
      {photo && (
        <DropdownMenu open={open} onOpenChange={setOpen}>
          <DropdownMenuTrigger asChild>
            <IconButton label="Attach" className="hidden [@media(pointer:coarse)]:inline-flex">
              <Paperclip />
            </IconButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuItem onSelect={() => cameraRef.current?.click()}>
              <Camera aria-hidden /> {t("attach.camera")}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => fileRef.current?.click()}>
              <Paperclip aria-hidden /> {t("attach.file")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      <HiddenFileInput ref={fileRef} accept={`image/*,${ATTACHMENT_ACCEPT}`} multiple onFiles={onFiles} />
      {photo && <HiddenFileInput ref={cameraRef} accept="image/*" capture="environment" onFiles={onFiles} />}
    </>
  );
}

export function AttachmentChips({ items, onRemove }: { items: Attachment[]; onRemove: (i: number) => void }) {
  if (!items.length) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {items.map((a, i) => (
        <Badge key={`${a.name}${i}`} variant="secondary" className="max-w-full">
          <FileText aria-hidden />
          <span className="truncate">
            {a.name}
            {a.truncated ? " (trimmed)" : ""}
          </span>
          <IconButton label={`Remove ${a.name}`} size="icon-xs" onClick={() => onRemove(i)}>
            <X />
          </IconButton>
        </Badge>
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
    <Alert variant="destructive">
      <AlertTitle>{advice.title}</AlertTitle>
      <AlertDescription>
        <p>{advice.body}</p>
        <div className="flex flex-wrap gap-2 pt-1">
          {advice.action?.switchToProviderId && (
            <Button variant="secondary" size="sm" disabled={busy} onClick={() => void act()}>
              {advice.action.label}
            </Button>
          )}
          {onDismiss && (
            <Button variant="ghost" size="sm" onClick={onDismiss}>
              Dismiss
            </Button>
          )}
        </div>
      </AlertDescription>
    </Alert>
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

// The tip arrives after the transcript has scrolled, so it brings itself into view.
const reveal = (el: HTMLElement | null) => el?.scrollIntoView({ block: "nearest" });

/** Shown from send until the reply has something to read; a tip joins after 2s. */
export function LoadingTip({ waiting }: { waiting: boolean }) {
  const t = useT();
  const [tip, setTip] = useState<string | null>(null);
  useEffect(() => {
    if (!waiting) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- mount-time fetch / external sync
      setTip(null);
      return;
    }
    const timer = window.setTimeout(() => setTip(TIPS[Math.floor(Math.random() * TIPS.length)]), 2000);
    return () => window.clearTimeout(timer);
  }, [waiting]);
  if (!waiting) return null;
  return (
    <div className="flex flex-col gap-1 text-sm text-muted-foreground">
      <p role="status" className="animate-pulse">{t("thinking.live")}</p>
      {tip && <p ref={reveal}>{tip}</p>}
    </div>
  );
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
    <div className="flex flex-wrap items-center gap-2">
      {queue.map((q, i) => (
        <Badge key={i} variant="outline" className="max-w-full">
          <span className="truncate">
            {t("chat.queued")}: {q.slice(0, 40)}
          </span>
        </Badge>
      ))}
      <IconButton label="Clear queue" size="icon-xs" onClick={onClear}>
        <X />
      </IconButton>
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
  return <span className="text-xs text-muted-foreground">{children}</span>;
}
