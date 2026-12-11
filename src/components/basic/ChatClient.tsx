"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useVoiceOut } from "@/hooks/useVoiceOut";
import { useVoiceInput } from "@/hooks/useVoiceInput";
import { useHorizontalWheel } from "@/hooks/useHorizontalWheel";
import { useDragScroll } from "@/hooks/useDragScroll";
import { useChat } from "@ai-sdk/react";
import type { UIMessage } from "ai";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { AgentMode } from "@/lib/jarvis-agent";
import QuizPlayer, { type QuizData } from "@/components/basic/QuizPlayer";
import { VOICE_OPTIONS } from "@/lib/voices";
import { firstText, groupSessions, isImagePart, mergeHistory } from "@/lib/chat-sessions";
import type { ChatBootstrap } from "@/lib/bootstrap";


/* ---- Icons: Material Symbols Rounded (the exact family the reference renders) ---- */
type IconProps = { className?: string; filled?: boolean; muted?: boolean };

function Sym(name: string, p: IconProps) {
  const m = p.className?.match(/(?:^|\s)h-(\d+(?:\.\d+)?)/);
  const px = m ? parseFloat(m[1]) * 4 : 24;
  return (
    <span
      aria-hidden
      className={`material-symbols-rounded select-none ${p.className ?? ""}`}
      style={{
        fontSize: `${px}px`,
        fontVariationSettings: `'FILL' ${p.filled ? 1 : 0}, 'wght' 400, 'GRAD' 0, 'opsz' 24`,
      }}
    >
      {name}
    </span>
  );
}

const Icon = {
  Menu: (p: IconProps) => Sym("menu", p),
  Edit: (p: IconProps) => Sym("edit", p),
  Compose: (p: IconProps) => Sym("edit_square", p),
  Plus: (p: IconProps) => Sym("add", p),
  Camera: (p: IconProps) => Sym("photo_camera", p),
  Mic: (p: IconProps) => Sym("mic", p),
  ArrowUp: (p: IconProps) => Sym("arrow_upward", p),
  Square: (p: IconProps) => Sym("stop", p),
  Close: (p: IconProps) => Sym("close", p),
  Copy: (p: IconProps) => Sym("content_copy", p),
  Check: (p: IconProps) => Sym("check", p),
  ThumbUp: (p: IconProps) => Sym("thumb_up", p),
  ThumbDown: (p: IconProps) => Sym("thumb_down", p),
  Refresh: (p: IconProps) => Sym("refresh", p),
  Volume: (p: IconProps) => Sym(p.muted ? "volume_off" : "volume_up", p),
  Settings: (p: IconProps) => Sym("settings", p),
  Database: (p: IconProps) => Sym("database", p),
  Quiz: (p: IconProps) => Sym("quiz", p),
  Calendar: (p: IconProps) => Sym("calendar_month", p),
  Mail: (p: IconProps) => Sym("mail", p),
  News: (p: IconProps) => Sym("newspaper", p),
  List: (p: IconProps) => Sym("checklist", p),
  Idea: (p: IconProps) => Sym("lightbulb", p),
  Panel: (p: IconProps) => Sym("left_panel_close", p),
  ChevronDown: (p: IconProps) => Sym("arrow_drop_down", p),
  ChevronRight: (p: IconProps) => Sym("chevron_right", p),
  ArrowUpRight: (p: IconProps) => Sym("north_east", p),
  Image: (p: IconProps) => Sym("image", p),
  Chat: (p: IconProps) => Sym("chat_bubble", p),
  Share: (p: IconProps) => Sym("share", p),
  Upload: (p: IconProps) => Sym("add_photo_alternate", p),
  /* Brand spark stays a generic mark — the reference's logo itself is proprietary. */
  Spark: (p: { className?: string }) => (
    <svg className={p.className} viewBox="0 0 24 24" fill="currentColor">
      <path d="M12 2c.6 4.8 4.2 8.4 9 9-4.8.6-8.4 4.2-9 9-.6-4.8-4.2-8.4-9-9 4.8-.6 8.4-4.2 9-9z" />
    </svg>
  ),
};

/* Spark mark — brand and assistant avatar. */
function LogoTile({ className }: { className?: string }) {
  return <Icon.Spark className={`shrink-0 text-accent ${className ?? "h-6 w-6"}`} />;
}

/* Searchable model picker, mirroring the reference's model dropdown. */
function ModelMenu({
  current,
  onSelect,
  onClose,
  align,
}: {
  current: string;
  onSelect: (m: string) => void;
  onClose: () => void;
  align: "left" | "right";
}) {
  const [query, setQuery] = useState("");
  const [models, setModels] = useState<string[] | null>(null);
  const [error, setError] = useState("");
  const rootRef = useRef<HTMLDivElement | null>(null);

  // Menu mounts on open: outside-click and Escape both dismiss it.
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  useEffect(() => {
    fetch("/api/models")
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d?.models)) setModels(d.models);
        else setError(typeof d?.error === "string" ? d.error : "Could not load models");
      })
      .catch(() => setError("Could not load models"));
  }, []);

  const filtered = (models ?? []).filter((m) =>
    m.toLowerCase().includes(query.trim().toLowerCase()),
  );

  return (
    <div
      ref={rootRef}
      className={`menu-elevated absolute z-30 w-72 rounded-2xl border border-border bg-surface p-2 ${
        align === "right" ? "bottom-full right-0 mb-2" : "left-0 top-full mt-2"
      }`}
    >
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search models…"
        className="w-full rounded-xl border border-border bg-input px-3 py-2 text-sm text-foreground outline-none placeholder:text-muted focus:border-link"
      />
      <div className="mt-1 max-h-64 overflow-y-auto">
        {models === null && !error && (
          <p className="px-3 py-2 text-sm text-muted">Loading models…</p>
        )}
        {error && <p className="px-3 py-2 text-sm text-muted">{error} — set it in Settings.</p>}
        {models !== null && filtered.length === 0 && (
          <p className="px-3 py-2 text-sm text-muted">No models match “{query}”</p>
        )}
        {filtered.map((m) => (
          <button
            key={m}
            onClick={() => onSelect(m)}
            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm text-foreground hover:bg-surface-hover"
          >
            <Icon.Check className={`h-4 w-4 shrink-0 ${m === current ? "text-link" : "opacity-0"}`} />
            <span className="truncate">{m}</span>
          </button>
        ))}
      </div>
      <Link
        href="/basic/settings"
        className="mt-1 flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-foreground hover:bg-surface-hover"
      >
        <Icon.Settings className="h-4 w-4 text-muted" />
        Change provider in Settings
      </Link>
    </div>
  );
}

const STATUS_LABELS: Record<string, string> = {
  get_news: "Fetching news",
  web_search: "Searching",
  read_web_page: "Reading",
  make_quiz: "Creating your quiz",
  add_note: "Saving note",
  search_notes: "Searching notes",
  add_todo: "Adding to-do",
  complete_todo: "Updating to-do",
  list_todos: "Checking to-dos",
  add_event: "Adding event",
  list_events: "Checking schedule",
  list_recent_emails: "Checking email",
  read_email: "Reading email",
  create_email_draft: "Drafting email",
  get_weather: "Checking weather",
  search_documents: "Searching your documents",
  list_calendar_events: "Checking calendar",
  search_calendar_events: "Searching calendar",
  create_calendar_event: "Creating event",
  list_tasks: "Checking tasks",
  add_task: "Adding task",
  remember: "Saving to memory",
  search_memory: "Recalling memories",
  set_reminder: "Setting reminder",
  create_schedule: "Creating schedule",
  generate_image: "Generating image",
  generate_video: "Generating video (this can take a few minutes)",
  check_video: "Checking video generation",
  search_history: "Searching conversations",
  run_code: "Running code",
};

/* Home tool cards: the six most-used entry points. The full catalog lives in
 * the /os tools grid; everything here is also reachable by just asking. */
const TOOLS: ReadonlyArray<
  | { kind: "prefill"; icon: typeof Icon.Image; title: string; subtitle: string; prefill: string }
  | { kind: "mode"; icon: typeof Icon.Idea; title: string; subtitle: string; mode: AgentMode }
  | { kind: "prompt"; icon: typeof Icon.News; title: string; subtitle: string; prompt: string }
> = [
  {
    kind: "prefill",
    icon: Icon.Image,
    title: "Image studio",
    subtitle: "pictures from a description",
    prefill: "Generate an image of ",
  },
  {
    kind: "mode",
    icon: Icon.Idea,
    title: "Deep Research",
    subtitle: "multi-hop, cited answers",
    mode: "research",
  },
  {
    kind: "prompt",
    icon: Icon.News,
    title: "News briefing",
    subtitle: "headlines from your feeds",
    prompt: "Give me the latest news headlines",
  },
  {
    kind: "prefill",
    icon: Icon.Refresh,
    title: "Reminders",
    subtitle: "with push notifications",
    prefill: "Remind me to ",
  },
  {
    kind: "prompt",
    icon: Icon.Database,
    title: "Memory",
    subtitle: "remembers across sessions",
    prompt: "What do you remember about me?",
  },
  {
    kind: "prefill",
    icon: Icon.Quiz,
    title: "Quiz me",
    subtitle: "playable, any topic",
    prefill: "Make me a quiz about ",
  },
];

const VOICES = VOICE_OPTIONS;

function timeGreeting() {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

/* Agent modes: everyday chat vs. multi-hop web research with cited sources. */
const MODES: ReadonlyArray<{ value: AgentMode; label: string; title: string }> = [
  { value: "chat", label: "Chat", title: "Everyday conversation" },
  { value: "research", label: "Deep Research", title: "Multi-hop web research with cited sources" },
];

export default function ChatClient({ bootstrap }: { bootstrap: ChatBootstrap }) {
  const router = useRouter();
  const toolRowRef = useHorizontalWheel<HTMLDivElement>();
  const toolDrag = useDragScroll<HTMLDivElement>();
  const attachToolDrag = toolDrag.attach;
  // Stable merged ref: an inline arrow would re-run every render and stack
  // another wheel listener each time.
  const toolRowRefs = useCallback(
    (el: HTMLDivElement | null) => {
      attachToolDrag(el);
      const detachWheel = toolRowRef(el);
      return () => {
        detachWheel?.();
        attachToolDrag(null);
      };
    },
    [toolRowRef, attachToolDrag],
  );
  const storageOffline = !!bootstrap.storageError;
  const [greeting, setGreeting] = useState("");
  const [input, setInput] = useState("");
  const [error, setError] = useState("");
  const visionCapable = bootstrap.visionCapable;
  const [model, setModel] = useState(bootstrap.model);
  const [modelMenuOpen, setModelMenuOpen] = useState(false);

  const selectModel = useCallback((m: string) => {
    setModel(m);
    setModelMenuOpen(false);
    fetch("/api/models", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: m }),
    }).catch(() => {});
  }, []);
  const [imageB64, setImageB64] = useState<string | null>(null);
  const [mode, setMode] = useState<AgentMode>("chat");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [railCollapsed, setRailCollapsed] = useState(false);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const attachRef = useRef<HTMLDivElement | null>(null);

  // Attach popover: outside-click and Escape dismiss it.
  useEffect(() => {
    if (!attachMenuOpen) return;
    const onDown = (e: PointerEvent) => {
      if (!attachRef.current?.contains(e.target as Node)) setAttachMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAttachMenuOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [attachMenuOpen]);

  const [followups, setFollowups] = useState<string[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const [copiedIdx, setCopiedIdx] = useState<string | null>(null);
  const [speakingIdx, setSpeakingIdx] = useState<string | null>(null);
  const [ratings, setRatings] = useState<Record<string, "up" | "down">>({});
  const [voiceMode, setVoiceMode] = useState(false);
  const [voiceStage, setVoiceStage] = useState<"onboarding" | "picker" | "session">("session");
  const [voice, setVoice] = useState(VOICES[0].value);
  const [micPaused, setMicPaused] = useState(false);
  const [cameraMode, setCameraMode] = useState(false);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const greetedRef = useRef(false);
  const { speak, stop: stopSpeech, muted, setSound, speaking } = useVoiceOut();

  const [history, setHistory] = useState<UIMessage[]>(bootstrap.messages);
  // Latest transcript for the onError callback (registered with the hook below
  // but firing later); synced in an effect after `messages` exists.
  const messagesRef = useRef<UIMessage[]>([]);

  const chat = useChat({
    id: "jarvis",
    messages: bootstrap.messages,
    onFinish: ({ message, messages: updated }) => {
      // Track finished exchanges so Recent/History include chats created in
      // this visit (bootstrap.messages alone is static for the whole session).
      setHistory((h) => mergeHistory(h, updated));
      const text = message.parts
        .filter((p): p is { type: "text"; text: string } => p.type === "text")
        .map((p) => p.text)
        .join("\n");
      if (text.trim()) {
        setSpeakingIdx(message.id);
        speak(text).then(() => setSpeakingIdx(null));
      }
    },
    onError: (e) => {
      setError(e.message);
      // A provider that rejects image input leaves the attachment in the
      // transcript — every later send would replay it into the same error
      // ("image not supported" loop). Salvage: drop image parts so the next
      // turn works. Gated on an image actually being present and matched
      // narrowly ("unsupported" alone appears in unrelated provider errors):
      // a false positive here would permanently strip attachments.
      if (
        /vision|image|multimodal/i.test(e.message) &&
        messagesRef.current.some((m) => m.parts.some(isImagePart))
      ) {
        setMessages(messagesRef.current.map((m) => ({ ...m, parts: m.parts.filter((p) => !isImagePart(p)) })));
      }
    },
  });
  const { messages, sendMessage, status: chatStatus, stop: stopChat, regenerate: regenerateChat, setMessages, clearError } =
    chat;

  // Keep the ref in sync for callbacks registered above (onError salvage).
  useEffect(() => {
    messagesRef.current = messages;
  });

  const streaming = chatStatus === "submitted" || chatStatus === "streaming";

  // Transcript-clear with a short undo window. Declared before `send` so the
  // send path can disarm it.
  const [cleared, setCleared] = useState<UIMessage[] | null>(null);
  const clearTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => clearTimeout(clearTimer.current), []);

  const send = useCallback(
    (text: string, image?: string | null) => {
      const trimmed = text.trim();
      if ((!trimmed && !image) || streaming) return;
      stopSpeech(); // never let an old reply keep talking over a new input
      setError("");
      clearError();
      // A send after a clear makes the armed undo stale — restoring would
      // clobber this message.
      setCleared(null);
      clearTimeout(clearTimer.current);
      setInput("");
      setImageB64(null);
      sendMessage(
        {
          text: trimmed,
          ...(image ? { files: [{ type: "file" as const, mediaType: "image/jpeg", url: image }] } : {}),
        },
        { body: { mode } },
      );
    },
    [streaming, sendMessage, clearError, stopSpeech, mode],
  );

  const { listening, supported, interim, error: sttError, phase, start, stop } = useVoiceInput(
    (text) => send(text),
    { cloudStt: bootstrap.cloudStt },
  );

  const scrollToBottom = useCallback(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, []);

  const lastParts = messages.at(-1)?.parts;
  useEffect(() => {
    scrollToBottom();
  }, [messages, lastParts, scrollToBottom]);

  useEffect(() => {
    // One-time mount hydration of persisted UI state (time-of-day greeting,
    // saved voice) — cannot run during render because localStorage is
    // browser-only and the greeting depends on wall-clock time.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setGreeting(timeGreeting());
    const savedVoice = localStorage.getItem("jarvis-voice");
     
    if (savedVoice && VOICES.some((v) => v.value === savedVoice)) setVoice(savedVoice);

    if (!bootstrap.messages.length && !greetedRef.current) {
      greetedRef.current = true;
      const local = new Date().toISOString();
      fetch(`/api/greeting?local=${encodeURIComponent(local)}&headlines=1`)
        .then((r) => (r.ok ? r.json() : null))
        .then((g) => {
          if (!g?.text) return;
          setMessages([
            { id: "greeting", role: "assistant", parts: [{ type: "text", text: g.text }] },
          ]);
          speak(g.text);
        })
        .catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Speaking state clears when playback ends; clear the active button with it.
  useEffect(() => {
    // Derived-state reset tied to an external signal (audio playback end).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!speaking) setSpeakingIdx(null);
  }, [speaking]);

  const readAloud = useCallback(
    (id: string, text: string) => {
      if (muted) return;
      const isThis = speakingIdx === id;
      stopSpeech();
      setSpeakingIdx(isThis ? null : id);
      if (!isThis) speak(text);
    },
    [muted, speakingIdx, speak, stopSpeech],
  );


  const saveEdit = useCallback(
    (id: string, text: string) => {
      if (streaming) return;
      const idx = messages.findIndex((m) => m.id === id);
      if (idx === -1) return;
      setEditing(null);
      setMessages(messages.slice(0, idx));
      const imagePart = messages[idx].parts.find(
        (p): p is { type: "file"; mediaType: string; url: string } => p.type === "file",
      );
      send(text, imagePart ? imagePart.url : null);
    },
    [messages, streaming, send, setMessages],
  );

  async function onPickImage(file: File) {
    const { promise, resolve, reject } = Promise.withResolvers<string>();
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(file);
    setImageB64(await promise);
  }

  const copy = useCallback((idx: string, text: string) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopiedIdx(idx);
      setTimeout(() => setCopiedIdx(null), 1500);
    });
  }, []);

  const rate = useCallback((idx: string, value: "up" | "down") => {
    setRatings((prev) => {
      const next = { ...prev };
      if (next[idx] === value) delete next[idx];
      else next[idx] = value;
      return next;
    });
  }, []);


  /* ---- Camera (live) mode ---- */
  const openCamera = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment", width: { ideal: 1280 } },
      });
      cameraStreamRef.current = stream;
      setCameraMode(true);
    } catch {
      setError("Camera access was denied. Allow the camera and try again.");
    }
  }, []);

  useEffect(() => {
    if (cameraMode && videoRef.current && cameraStreamRef.current) {
      videoRef.current.srcObject = cameraStreamRef.current;
      videoRef.current.play().catch(() => {});
    }
  }, [cameraMode]);

  const closeCamera = useCallback(() => {
    cameraStreamRef.current?.getTracks().forEach((t) => t.stop());
    cameraStreamRef.current = null;
    setCameraMode(false);
  }, []);

  // Unmount with the camera overlay open (e.g. browser Back): release the
  // stream so the camera indicator light turns off.
  useEffect(
    () => () => {
      cameraStreamRef.current?.getTracks().forEach((t) => t.stop());
    },
    [],
  );

  const captureAndAttach = useCallback(() => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) return;
    const canvas = document.createElement("canvas");
    const maxDim = 1024;
    const scale = Math.min(1, maxDim / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    canvas.getContext("2d")?.drawImage(video, 0, 0, canvas.width, canvas.height);
    setImageB64(canvas.toDataURL("image/jpeg", 0.85));
    closeCamera();
  }, [closeCamera]);

  /* ---- Voice mode: onboarding, picker, session ---- */
  const startVoiceMode = useCallback(() => {
    setMicPaused(false);
    setVoiceStage(localStorage.getItem("jarvis-voice-onboarded") ? "session" : "onboarding");
    setVoiceMode(true);
    if (supported && localStorage.getItem("jarvis-voice-onboarded")) start();
  }, [start, supported]);

  const beginVoiceSession = useCallback(() => {
    localStorage.setItem("jarvis-voice-onboarded", "1");
    localStorage.setItem("jarvis-voice", voice);
    setVoiceStage("session");
    if (supported) start();
  }, [start, supported, voice]);

  const endVoiceMode = useCallback(() => {
    setVoiceMode(false);
    setMicPaused(false);
    stop();
    stopSpeech();
  }, [stop, stopSpeech]);

  const toggleMicPaused = useCallback(() => {
    // Updater stays pure: pausing is stopped by the effect below; unpausing
    // resumes through the hands-free loop, which also waits for
    // streaming/speaking/sttError.
    setMicPaused((p) => !p);
  }, []);

  // Pause = halt the live recognizer. (StrictMode double-invokes state
  // updaters, so the stop() side effect must not live in the updater.)
  useEffect(() => {
    if (voiceMode && voiceStage === "session" && micPaused) stop();
  }, [voiceMode, voiceStage, micPaused, stop]);

  // Hands-free loop: after JARVIS finishes speaking, listen again — unless the
  // mic errored (permission, unsupported, etc.); then wait for a manual tap.
  useEffect(() => {
    if (!voiceMode || voiceStage !== "session" || sttError || micPaused || streaming || phase !== "idle" || speaking) return;
    const t = setTimeout(() => {
      if (voiceMode && !micPaused && !sttError) start();
    }, 500);
    return () => clearTimeout(t);
  }, [voiceMode, voiceStage, sttError, micPaused, streaming, phase, speaking, start]);

  const sessions = useMemo(() => groupSessions(mergeHistory(history, messages)), [history, messages]);
  const empty = messages.length === 0;

  // Transcript-clear with a short undo window: the previous messages stay in
  // Recent, the server rows are wiped immediately, and the pill re-persists
  // the transcript if undone.
  const emptyMainRef = useRef<HTMLDivElement | null>(null);
  const clearReq = useRef<Promise<unknown> | null>(null);
  const clearTranscript = useCallback(() => {
    if (!messages.length) return;
    const prev = messages;
    setMessages([]);
    setError("");
    setFollowups([]);
    setCleared(prev);
    clearTimeout(clearTimer.current);
    clearTimer.current = window.setTimeout(() => setCleared(null), 6000);
    // Wipe server rows now — not lazily on the next send — so a reload before
    // the next send can't resurrect the cleared transcript. keepalive lets the
    // request survive an immediate navigation. The in-flight promise is kept
    // so the undo's PATCH can be sequenced after it.
    clearReq.current = fetch("/api/chat", { method: "DELETE", keepalive: true }).catch(() => {});
  }, [messages, setMessages]);
  const restoreCleared = useCallback(() => {
    clearTimeout(clearTimer.current);
    setCleared(null);
    if (!cleared) return;
    setMessages(cleared);
    // Sequence the re-persist after any in-flight DELETE — otherwise the late
    // delete wipes the rows the undo just re-inserted.
    const settled = clearReq.current ?? Promise.resolve();
    clearReq.current = settled
      .then(() =>
        fetch("/api/chat", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ messages: cleared }),
        }),
      )
      .catch(() => {});
  }, [cleared, setMessages]);
  // The transcript and empty-state <main> share one DOM node (same element
  // position in the JSX tree), so the transcript's scroll position survives
  // the branch flip — start the empty state at the top.
  useEffect(() => {
    if (empty) emptyMainRef.current?.scrollTo(0, 0);
  }, [empty]);

  // Live activity steps, derived from the AI SDK's streamed tool parts
  // (input-streaming/available = tool executing; output-available = finished).
  // Finished tools stay listed dimmed; the running one pulses at the bottom.
  const toolSteps = useMemo(() => {
    if (!streaming) return [] as { label: string; running: boolean }[];
    const last = messages[messages.length - 1];
    if (!last || last.role !== "assistant") return [];
    const steps: { label: string; running: boolean }[] = [];
    for (const p of last.parts) {
      if (typeof p.type !== "string" || !p.type.startsWith("tool-")) continue;
      if (!("state" in p)) continue;
      const state = p.state;
      const isError = state === "output-error";
      if (state !== "input-streaming" && state !== "input-available" && state !== "output-available" && !isError)
        continue;
      steps.push({
        label: STATUS_LABELS[p.type.replace("tool-", "")] ?? "Analyzing",
        running: state !== "output-available" && !isError,
      });
    }
    return steps;
  }, [streaming, messages]);

  const canSend = (input.trim().length > 0 || imageB64) && !streaming;

  // Suggested follow-ups: fetched once a reply finishes, cleared on new input.
  useEffect(() => {
    if (streaming) return;
    const last = messages[messages.length - 1];
    if (!last || last.role !== "assistant") {
      // Reset follow-ups when the transcript tail changes (not derivable in render).
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setFollowups([]);
      return;
    }
    const text = firstText(last).trim();
    if (!text) {
       
      setFollowups([]);
      return;
    }
    let cancelled = false;
    const t = setTimeout(() => {
      fetch("/api/followups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reply: text }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (!cancelled && Array.isArray(d?.suggestions) && d.suggestions.length) {
            setFollowups(d.suggestions);
          }
        })
        .catch(() => {});
    }, 500);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [streaming, messages]);

  const shareChat = useCallback(() => {
    const text = messages
      .map((m) => `${m.role === "user" ? "You" : "JARVIS"}: ${firstText(m)}`)
      .join("\n\n");
    if (navigator.share) {
      navigator.share({ title: "JARVIS conversation", text }).catch(() => {});
    } else {
      navigator.clipboard.writeText(text).catch(() => {});
    }
  }, [messages]);

  // Attachment preview: small rounded thumbnail with an × remove button,
  // pinned above the composer input (matches the elle-style chat design).
  const imageAttached = imageB64 ? (
    <div className="mb-2 flex">
      <div className="relative">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={imageB64}
          alt="Attached image"
          className="h-16 w-16 rounded-2xl border border-border object-cover"
        />
        <button
          onClick={() => setImageB64(null)}
          title="Remove image"
          aria-label="Remove image"
          className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-foreground text-background shadow-md transition-transform hover:scale-110"
        >
          <Icon.Close className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  ) : null;

  const modePicker = (
    <div className="mb-2 flex items-center justify-center">
      <div
        role="group"
        aria-label="Agent mode"
        className="flex items-center gap-1 rounded-full bg-surface p-1"
      >
        {MODES.map((m) => (
          <button
            key={m.value}
            onClick={() => setMode(m.value)}
            aria-pressed={mode === m.value}
            title={m.title}
            className={`flex h-8 items-center rounded-full px-3.5 text-[13px] font-medium transition-colors ${
              mode === m.value
                ? "grad-brand-deep text-white"
                : "text-muted hover:bg-surface-hover hover:text-foreground"
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>
    </div>
  );

  const composerPill = (
    <div className="flex items-center gap-2 rounded-[28px] bg-surface px-2 py-2">
      {visionCapable ? (
        <div ref={attachRef} className="relative">
          <button
            onClick={() => setAttachMenuOpen((o) => !o)}
            title="Add photos"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-foreground hover:bg-surface-hover"
          >
            <Icon.Plus className="h-6 w-6" />
          </button>
          {attachMenuOpen && (
            <div className="menu-elevated absolute bottom-full left-0 z-30 mb-2 w-56 rounded-2xl border border-border bg-surface p-2">
              <button
                onClick={() => {
                  setAttachMenuOpen(false);
                  fileInputRef.current?.click();
                }}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm text-foreground hover:bg-surface-hover"
              >
                <Icon.Upload className="h-5 w-5 text-muted" />
                Upload photo
              </button>
              <button
                onClick={() => {
                  setAttachMenuOpen(false);
                  openCamera();
                }}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm text-foreground hover:bg-surface-hover"
              >
                <Icon.Camera className="h-5 w-5 text-muted" />
                Take a photo
              </button>
            </div>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              // Reset only after the read finishes: resetting first invalidates
              // the File handle in some Chromium builds (see DocumentsSection).
              if (f) void onPickImage(f).finally(() => { e.target.value = ""; });
              else e.target.value = "";
            }}
          />
        </div>
      ) : (
        <span className="w-2" />
      )}
      <textarea
        value={input}
        onChange={(e) => setInput(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            send(input, imageB64);
          }
        }}
        ref={composerRef}
        rows={1}
        placeholder={listening ? "Listening…" : "Ask JARVIS anything"}
        className="max-h-40 min-w-0 flex-1 resize-none bg-transparent py-1.5 text-base font-normal leading-6 outline-none caret-accent placeholder:text-muted"
      />
      <button
        onClick={() => (voiceMode ? endVoiceMode() : startVoiceMode())}
        title="Voice conversation"
        aria-label="Voice conversation"
        className={`grad-brand-deep flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white ${
          listening ? "motion-safe:animate-pulse" : "opacity-90 hover:opacity-100"
        }`}
      >
        <Icon.Mic className="h-5 w-5" />
      </button>
      {streaming ? (
        <button
          onClick={() => stopChat()}
          title="Stop"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent-deep text-white hover:opacity-90"
        >
          <Icon.Square className="h-5 w-5" />
        </button>
      ) : (
        <button
          onClick={() => send(input, imageB64)}
          disabled={!canSend}
          title="Send"
          className={`grad-brand-deep flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white transition-opacity ${
            canSend ? "hover:opacity-90" : "opacity-40"
          }`}
        >
          <Icon.ArrowUp className="h-5 w-5" />
        </button>
      )}
    </div>
  );

  const sidebar = (
    <nav
      className={`fixed inset-y-0 left-0 z-40 flex w-72 flex-col bg-background transition-all md:static md:translate-x-0 ${
        railCollapsed ? "md:w-16" : "md:w-72"
      } border-r border-border ${sidebarOpen ? "translate-x-0" : "-translate-x-full"}`}
    >
      <div className="flex h-14 items-center gap-1 px-3 pt-3">
        <button
          onClick={() => setRailCollapsed((c) => !c)}
          className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted hover:bg-surface-hover md:flex"
          title={railCollapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          <Icon.Panel className="h-5 w-5" />
        </button>
        {!railCollapsed && (
          <span className="flex items-center gap-2 pl-1 text-lg font-medium text-foreground">
            <Icon.Spark className="h-6 w-6 text-accent" />
            JARVIS
          </span>
        )}
      </div>
      <button
        onClick={() => {
          clearTranscript();
          setSidebarOpen(false);
        }}
        title="New chat"
        className={`mx-3 mt-2 flex h-10 items-center gap-3 rounded-full border border-border px-4 text-sm font-medium text-foreground hover:bg-surface-hover ${
          railCollapsed ? "md:mx-auto md:w-10 md:justify-center md:px-0" : ""
        }`}
      >
        <Icon.Compose className="h-5 w-5 shrink-0" />
        {!railCollapsed && "New chat"}
      </button>
      <div className={`mt-6 flex-1 overflow-y-auto px-3 ${railCollapsed ? "md:hidden" : ""}`}>
        {sessions.length > 0 && (
          <p className="mb-2 ml-3 text-sm font-medium text-muted">Recent</p>
        )}
        <ul>
          {sessions.slice(0, 8).map((s) => (
            <li key={s.title}>
              <button
                onClick={() => {
                  // Opening another session invalidates the armed clear-undo.
                  setCleared(null);
                  clearTimeout(clearTimer.current);
                  setMessages(s.messages);
                  setError("");
                  setSidebarOpen(false);
                }}
                className="mb-1 w-full truncate rounded-full px-3 py-2 text-left text-sm text-foreground hover:bg-surface-hover"
                title={s.title}
              >
                {s.title}
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div className={`border-t border-border p-3 ${railCollapsed ? "md:px-2" : ""}`}>
        <Link
          href="/os"
          className={`flex items-center gap-3 rounded-full px-3 py-2 text-sm text-foreground hover:bg-surface-hover ${
            railCollapsed ? "md:justify-center" : ""
          }`}
          onClick={() => setSidebarOpen(false)}
        >
          <Icon.ArrowUpRight className="h-5 w-5 shrink-0 text-muted" />
          {!railCollapsed && "OS UI"}
        </Link>
        <Link
          href="/basic/data"
          className={`flex items-center gap-3 rounded-full px-3 py-2 text-sm text-foreground hover:bg-surface-hover ${
            railCollapsed ? "md:justify-center" : ""
          }`}
          onClick={() => setSidebarOpen(false)}
        >
          <Icon.Database className="h-5 w-5 shrink-0 text-muted" />
          {!railCollapsed && "My data"}
        </Link>
        <Link
          href="/basic/settings"
          className={`flex items-center gap-3 rounded-full px-3 py-2 text-sm text-foreground hover:bg-surface-hover ${
            railCollapsed ? "md:justify-center" : ""
          }`}
          onClick={() => setSidebarOpen(false)}
        >
          <Icon.Settings className="h-5 w-5 shrink-0 text-muted" />
          {!railCollapsed && "Settings & help"}
        </Link>
        <button
          onClick={() => {
            // Navigate regardless: a network failure during logout must still
            // return the user to the login screen.
            void fetch("/api/auth/logout", { method: "POST" })
              .catch(() => {})
              .finally(() => {
                router.replace("/login");
                router.refresh();
              });
          }}
          className={`flex w-full items-center gap-3 rounded-full px-3 py-2 text-sm text-muted hover:bg-surface-hover hover:text-foreground ${
            railCollapsed ? "md:justify-center" : ""
          }`}
        >
          <Icon.Close className="h-5 w-5 shrink-0 text-muted" />
          {!railCollapsed && "Logout"}
        </button>
      </div>
    </nav>
  );

  return (
    <div className="flex h-dvh w-full overflow-hidden">
      <h1 className="sr-only">JARVIS chat</h1>
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/40 md:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}
      {sidebar}

      <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Top bar: hamburger, model, compose — per mockups */}
        <header className="flex items-center justify-between px-4 py-3 md:px-6">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setSidebarOpen((o) => !o)}
              className="flex h-10 w-10 items-center justify-center rounded-full text-muted hover:bg-surface-hover md:hidden"
              title="Menu"
            >
              <Icon.Menu className="h-6 w-6" />
            </button>
            <div className="relative">
              <button
                onClick={() => setModelMenuOpen((o) => !o)}
                className="flex items-center gap-2 rounded-full px-3 py-1.5 hover:bg-surface-hover"
                title="Model"
              >
                <LogoTile className="h-5 w-5" />
                <span className="text-base font-medium text-foreground">{model ? model.split("/").pop() : "JARVIS"}</span>
                <Icon.ChevronDown className="h-4 w-4 text-muted" />
              </button>
              {modelMenuOpen && (
                <ModelMenu current={model} onSelect={selectModel} onClose={() => setModelMenuOpen(false)} align="left" />
              )}
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={() => setSound(muted)}
              aria-pressed={!muted}
              title={muted ? "Sound off — replies are text-only" : "Sound on — replies are spoken aloud"}
              className={`flex h-10 w-10 items-center justify-center rounded-full transition-colors hover:bg-surface-hover ${muted ? "text-muted" : "text-foreground"}`}
            >
              <Icon.Volume className="h-5 w-5" muted={muted} />
            </button>
            {messages.length > 0 && (
              <button
                onClick={shareChat}
                className="flex h-10 w-10 items-center justify-center rounded-full text-muted hover:bg-surface-hover"
                title="Share conversation"
              >
                <Icon.Share className="h-5 w-5" />
              </button>
            )}
            <button
              onClick={clearTranscript}
              className="flex h-10 w-10 items-center justify-center rounded-full text-foreground hover:bg-surface-hover"
              title="New chat"
            >
              <Icon.Compose className="h-5 w-5" />
            </button>
            <Link
              href="/basic/settings"
              className="grad-brand-deep ml-1 flex h-9 w-9 items-center justify-center rounded-full text-sm font-bold text-white"
              title="Settings & help"
            >
              J
            </Link>
          </div>
        </header>
        {cleared && (
          <div className="flex justify-center px-4 pt-2">
            <button
              onClick={restoreCleared}
              role="status"
              className="menu-elevated flex items-center gap-2 rounded-full border border-border bg-surface px-4 py-2 text-sm font-medium text-foreground hover:bg-surface-hover"
            >
              Transcript cleared <span className="font-semibold text-accent">— UNDO</span>
            </button>
          </div>
        )}

        {empty ? (
          <main
            ref={emptyMainRef}
            className="no-scrollbar relative mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col overflow-y-auto overflow-x-hidden px-4 pb-6 md:px-6 [&>*]:shrink-0"
          >
            <section className="relative pt-10 md:pt-20 md:text-center">
              <h2 className="max-w-md text-[34px] font-extrabold leading-[1.15] tracking-tight text-foreground md:mx-auto md:text-[44px]">
                {greeting || "Good day"}, sir
              </h2>
              <p className="mt-2 text-base font-medium text-muted md:mx-auto">Ask anything — or start from a card below.</p>
            </section>
            <div className="relative mt-8 md:mt-10">
              {imageAttached}
              {modePicker}
              {composerPill}
            </div>
            {/* Tool cards — entry points into real capabilities */}
            <div
              ref={toolRowRefs}
              onPointerDown={toolDrag.onPointerDown}
              onPointerMove={toolDrag.onPointerMove}
              onPointerUp={toolDrag.onPointerUp}
              onPointerCancel={toolDrag.onPointerCancel}
              onClickCapture={toolDrag.onClickCapture}
              className="no-scrollbar relative -mx-4 mt-6 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto overscroll-x-contain px-4 pb-2 cursor-grab select-none active:cursor-grabbing md:-mx-6 md:mt-8 md:scroll-px-6 md:justify-center-safe md:gap-4 md:px-6 [mask-image:linear-gradient(to_right,transparent,black_32px,black_calc(100%-32px),transparent)]"
            >
              {TOOLS.map((t) => (
                <button
                  key={t.title}
                  onClick={() => {
                    if (t.kind === "prefill") {
                      setInput(t.prefill);
                      composerRef.current?.focus();
                    } else if (t.kind === "mode") {
                      setMode(t.mode);
                      composerRef.current?.focus();
                    } else {
                      send(t.prompt);
                    }
                  }}
                  disabled={streaming}
                  title={t.subtitle}
                  className="group flex h-36 w-40 shrink-0 snap-start flex-col justify-between rounded-3xl border border-border bg-surface p-4 text-left hover:bg-surface-hover disabled:opacity-50 md:h-44 md:w-56 md:p-5"
                >
                  <span className="block text-lg font-bold leading-6 text-foreground md:text-xl md:leading-7">{t.title}</span>
                  <span className="flex items-end justify-between gap-3">
                    <span className="min-w-0 flex-1 text-[13px] leading-4 text-muted md:text-sm md:leading-5">{t.subtitle}</span>
                    <Icon.ArrowUpRight className="h-5 w-5 shrink-0 text-muted group-hover:text-foreground" />
                  </span>
                </button>
              ))}
            </div>
            {sessions.length > 0 && (
              <section className="relative mt-8">
                <h3 className="mb-1 text-lg font-bold text-foreground">History</h3>
                <ul>
                  {sessions.slice(0, 5).map((s) => (
                    <li key={s.title}>
                      <button
                        onClick={() => {
                          // Opening another session invalidates the armed clear-undo.
                          setCleared(null);
                          clearTimeout(clearTimer.current);
                          setMessages(s.messages);
                          setError("");
                          setSidebarOpen(false);
                        }}
                        className="flex w-full items-center gap-3 rounded-2xl px-1 py-3 text-left hover:bg-surface-hover"
                        title={s.title}
                      >
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border bg-surface text-muted">
                          <Icon.Chat className="h-5 w-5" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-base font-medium text-foreground">{s.title}</span>
                          <span className="block text-[13px] text-muted">{s.messages.length} messages</span>
                        </span>
                        <Icon.ChevronRight className="h-5 w-5 shrink-0 text-muted" />
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </main>
        ) : (
          <main className="no-scrollbar mx-auto w-full max-w-3xl flex-1 space-y-6 overflow-y-auto px-4 pb-44 pt-2 md:px-6">
            {messages.map((m) => {
              const text = firstText(m);
              const quizPart =
                m.role === "assistant"
                  ? (m.parts.find(
                      (p): p is Extract<typeof p, { type: "tool-make_quiz"; state: "output-available" }> =>
                        p.type === "tool-make_quiz" && p.state === "output-available",
                    ) as { output?: { quiz?: QuizData } } | undefined)
                  : undefined;
              const quiz = quizPart?.output?.quiz;
              const sources =
                m.role === "assistant"
                  ? (() => {
                      const ws = m.parts.find(
                        (p): p is Extract<typeof p, { type: "tool-web_search"; state: "output-available" }> =>
                          p.type === "tool-web_search" && p.state === "output-available",
                      ) as { output?: { results?: { title: string; url: string }[] } } | undefined;
                      return ws?.output?.results ?? [];
                    })()
                  : [];
              const isLastAssistant =
                m.role === "assistant" && messages[messages.length - 1]?.id === m.id;
              const lastUserId = [...messages].reverse().find((x) => x.role === "user")?.id;
              const showUserActions = m.id === lastUserId && !streaming;
              return m.role === "user" ? (
                <div key={m.id} className="flex flex-col items-end gap-1.5">
                  {editing?.id === m.id ? (
                    <div className="w-full max-w-[85%] rounded-[20px] bg-surface-hover px-4 py-3">
                      <textarea
                        autoFocus
                        value={editing.text}
                        onChange={(e) => setEditing({ id: m.id, text: e.target.value })}
                        rows={2}
                        className="w-full resize-none bg-transparent text-base leading-6 outline-none"
                      />
                      <div className="mt-2 flex justify-end gap-2">
                        <button
                          onClick={() => setEditing(null)}
                          className="rounded-full border border-border px-4 py-1.5 text-xs font-medium text-muted hover:bg-surface"
                        >
                          Cancel
                        </button>
                        <button
                          onClick={() => saveEdit(m.id, editing.text)}
                          disabled={!editing.text.trim()}
                          className="rounded-full bg-accent px-4 py-1.5 text-xs font-medium text-white hover:bg-accent-hover disabled:opacity-40"
                        >
                          Send
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      {/* Attachments render as their own rounded cards above the text bubble */}
                      {m.parts
                        .filter((p): p is { type: "file"; mediaType: string; url: string } => p.type === "file")
                        .map((p, fi) => (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img key={fi} src={p.url} alt="Attached" className="max-h-72 max-w-[85%] rounded-2xl object-contain" />
                        ))}
                      {text.trim() && (
                        <div className="grad-brand-deep max-w-[85%] whitespace-pre-wrap rounded-[24px] px-5 py-4 text-base leading-6 text-white">
                          {text}
                        </div>
                      )}
                      <div className={`flex items-center gap-1 ${showUserActions ? "" : "invisible"}`}>
                        <button
                          onClick={() => copy(m.id, text)}
                          // Nothing to copy on an image-only message; keep the
                          // button in-flow (like the actions row) but untinted.
                          className={`flex h-7 w-7 items-center justify-center rounded-full text-muted hover:bg-surface-hover ${text.trim() ? "" : "invisible"}`}
                          title="Copy message"
                        >
                          {copiedIdx === m.id ? <Icon.Check className="h-3.5 w-3.5" /> : <Icon.Copy className="h-3.5 w-3.5" />}
                        </button>
                        <button
                          onClick={() => setEditing({ id: m.id, text })}
                          disabled={streaming}
                          className="flex h-7 w-7 items-center justify-center rounded-full text-muted hover:bg-surface-hover disabled:opacity-40"
                          title="Edit message"
                        >
                          <Icon.Edit className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ) : (
                <div key={m.id} className="min-w-0">
                  {text || sources.length > 0 || quiz ? (
                    <div className="rounded-3xl border border-border bg-surface px-5 py-4">
                  {text ? (
                    <div className="text-body text-foreground [&_a]:font-medium [&_a]:text-muted [&_a]:underline [&_h2]:mt-4 [&_h2]:text-lg [&_h2]:font-semibold [&_h3]:mt-3 [&_h3]:font-semibold [&_li]:my-1 [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:my-2 [&_strong]:font-semibold [&_ul]:list-disc [&_ul]:pl-6">
                      <ReactMarkdown
                        remarkPlugins={[remarkGfm]}
                        components={{
                          // Generated video clips render inline instead of as plain links.
                          a: ({ href, children }) => {
                            if (href && /^\/api\/videos\/\d+\/?(?:[?#].*)?$/.test(href)) {
                              const label =
                                typeof children === "string"
                                  ? children
                                  : Array.isArray(children)
                                    ? children.filter((c): c is string => typeof c === "string").join(" ")
                                    : "";
                              return (
                                <video
                                  src={href}
                                  controls
                                  preload="metadata"
                                  aria-label={label || "Generated video clip"}
                                  className="my-2 max-h-72 w-auto rounded-xl"
                                />
                              );
                            }
                            return <a href={href}>{children}</a>;
                          },
                        }}
                      >
                        {text}
                      </ReactMarkdown>
                    </div>
                  ) : null}
                  {sources.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {sources.slice(0, 3).map((src) => (
                        <a
                          key={src.url}
                          href={src.url}
                          target="_blank"
                          rel="noreferrer"
                          className="rounded-full border border-border px-3 py-1.5 text-xs text-muted hover:bg-surface-hover"
                          title={src.title}
                        >
                          {new URL(src.url).hostname.replace(/^www\./, "")}
                        </a>
                      ))}
                    </div>
                  )}
                  {quiz && (
                    <div className="mt-4">
                      <p className="mb-3 text-lg font-medium">{quiz.title}</p>
                      <QuizPlayer quiz={quiz} />
                    </div>
                  )}
                  {text && !(isLastAssistant && streaming) && (
                    <div className="mt-3 flex items-center gap-1 border-t border-border pt-3">
                      <button
                        onClick={() => copy(m.id, text)}
                        className="flex h-8 w-8 items-center justify-center rounded-full text-muted hover:bg-surface-hover"
                        title="Copy message"
                      >
                        {copiedIdx === m.id ? <Icon.Check className="h-4 w-4" /> : <Icon.Copy className="h-4 w-4" />}
                      </button>
                      <button
                        onClick={() => readAloud(m.id, text)}
                        className={`flex h-8 w-8 items-center justify-center rounded-full hover:bg-surface-hover ${speakingIdx === m.id ? "text-foreground" : "text-muted"}`}
                        title={speakingIdx === m.id ? "Stop reading" : "Read aloud"}
                      >
                        <Icon.Volume className="h-4 w-4" muted={speakingIdx === m.id} />
                      </button>
                      <button
                        onClick={() => rate(m.id, "up")}
                        className={`flex h-8 w-8 items-center justify-center rounded-full hover:bg-surface-hover ${ratings[m.id] === "up" ? "text-foreground" : "text-muted"}`}
                        title="Good response"
                      >
                        <Icon.ThumbUp className="h-4 w-4" filled={ratings[m.id] === "up"} />
                      </button>
                      <button
                        onClick={() => rate(m.id, "down")}
                        className={`flex h-8 w-8 items-center justify-center rounded-full hover:bg-surface-hover ${ratings[m.id] === "down" ? "text-foreground" : "text-muted"}`}
                        title="Bad response"
                      >
                        <Icon.ThumbDown className="h-4 w-4" filled={ratings[m.id] === "down"} />
                      </button>
                      <button
                        onClick={() => void regenerateChat({ messageId: m.id })}
                        disabled={streaming}
                        className="flex h-8 w-8 items-center justify-center rounded-full text-muted hover:bg-surface-hover disabled:opacity-40"
                        title="Regenerate"
                      >
                        <Icon.Refresh className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                    </div>
                  ) : isLastAssistant && streaming && toolSteps.length === 0 ? (
                    <div className="flex items-center gap-3">
                      <LogoTile className="h-6 w-6 motion-safe:animate-pulse" />
                      <span className="text-lg font-medium text-accent">Thinking…</span>
                    </div>
                  ) : null}
                </div>
              );
            })}
            {followups.length > 0 && !streaming && (
              <div className="flex flex-wrap gap-2 pt-2">
                {followups.map((f) => (
                  <button
                    key={f}
                    onClick={() => {
                      setFollowups([]);
                      send(f);
                    }}
                    className="rounded-full border border-border px-4 py-2 text-left text-sm text-foreground hover:bg-surface-hover"
                  >
                    {f}
                  </button>
                ))}
              </div>
            )}
            {interim && (
              <div className="flex justify-end">
                <div className="grad-brand-deep max-w-[85%] rounded-[24px] px-5 py-4 text-base italic leading-6 text-white/90">
                  {interim}
                </div>
              </div>
            )}
            {toolSteps.length > 0 && (
              <div className="space-y-2 px-1">
                {toolSteps.map((s, i) => (
                  <div key={i} className="flex items-center gap-3">
                    <LogoTile className={`h-5 w-5 ${s.running ? "motion-safe:animate-pulse" : "opacity-40"}`} />
                    <span className={`text-base font-medium ${s.running ? "text-accent" : "text-muted"}`}>
                      {s.label}
                      {s.running ? "…" : ""}
                    </span>
                  </div>
                ))}
              </div>
            )}
            {storageOffline && (
              <p
                role="alert"
                className="rounded-xl border border-warning/50 bg-warning/10 px-4 py-2 text-sm font-medium text-foreground"
              >
                Storage is offline — chat history is unavailable right now. Check the server or reset
                the local database.
              </p>
            )}
            {error && (
              <p className="rounded-xl border border-border bg-surface px-4 py-2 text-sm font-medium text-foreground">
                {error} — check the connection, or set the provider in Settings &rarr; AI provider.
              </p>
            )}
            <div ref={bottomRef} />
          </main>
        )}

        {/* Composer — floating over the transcript */}
        {!empty && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex justify-center px-4 pb-4">
            <div className="pointer-events-auto w-full max-w-3xl">
              {imageAttached}
              {modePicker}
              {composerPill}
            </div>
          </div>
        )}
      </div>

      {/* Camera (live) overlay */}
      {cameraMode && (
        <div className="fixed inset-0 z-50 flex flex-col bg-black">
          <video ref={videoRef} playsInline muted className="h-full w-full object-cover" />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center gap-6 pb-10">
            {imageB64 && (
              <div className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={imageB64}
                  alt="Captured frame"
                  className="h-16 w-16 rounded-2xl border-2 border-white/60 object-cover shadow-lg"
                />
                <span className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-white text-black shadow-md">
                  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="3">
                    <path d="M5 13l4 4L19 7" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
              </div>
            )}
            <div className="pointer-events-auto flex items-center gap-5">
              <button
                onClick={captureAndAttach}
                title="Capture frame and attach"
                className="flex h-14 w-14 items-center justify-center rounded-full bg-white text-black hover:bg-white/80"
              >
                <Icon.Camera className="h-6 w-6" />
              </button>
              <button
                onClick={closeCamera}
                title="Close camera"
                className="flex h-14 w-14 items-center justify-center rounded-full bg-white/20 text-white backdrop-blur hover:bg-white/30"
              >
                <Icon.Close className="h-6 w-6" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Voice mode: onboarding / picker / session */}
      {voiceMode && voiceStage === "onboarding" && (
        <div className="fixed inset-0 z-50 flex flex-col bg-background px-6 py-10">
          <h2 className="text-heading text-center text-foreground">Chat with voice</h2>
          <div className="mx-auto mt-10 w-full max-w-sm space-y-7">
            {[
              ["Just start talking", "Speak naturally — JARVIS listens and answers out loud."],
              ["Hands-free", "The conversation keeps going until you end it."],
              ["Pick a voice", "Ryan, Sonia, Guy, Aria and more — change it any time."],
            ].map(([title, desc]) => (
              <div key={title} className="flex items-start gap-4">
                <div className="grad-brand mt-1.5 h-3 w-3 shrink-0 rounded-full" />
                <div>
                  <p className="text-base font-semibold text-foreground">{title}</p>
                  <p className="text-sm leading-5 text-muted">{desc}</p>
                </div>
              </div>
            ))}
          </div>
          <div className="mx-auto mt-auto w-full max-w-sm space-y-3">
            <button
              onClick={() => setVoiceStage("picker")}
              className="grad-brand-deep w-full rounded-full py-4 text-base font-medium text-white hover:opacity-90"
            >
              Choose a voice
            </button>
            <button
              onClick={() => setVoiceStage("session")}
              className="w-full rounded-2xl border border-border py-4 text-base font-medium"
            >
              Just start
            </button>
          </div>
        </div>
      )}

      {voiceMode && voiceStage === "picker" && (
        <div className="fixed inset-0 z-50 flex flex-col items-center bg-background px-6 py-10">
          <div className="mt-4 text-center">
            <p className="text-xl text-foreground">Choose a voice</p>
            <p className="text-sm text-muted">You can change this later.</p>
          </div>
          <div className="relative mt-10 flex h-20 w-20 items-center justify-center">
            <div className="orb-halo" />
            <div
              className={`orb absolute inset-1 rounded-full ${listening || speaking ? "orb-live" : "orb-idle"}`}
              role="img"
              aria-label="Voice preview"
            />
          </div>
          <div className="mt-10 w-full max-w-sm space-y-2 overflow-y-auto">
            {VOICES.map((v) => (
              <button
                key={v.value}
                onClick={() => setVoice(v.value)}
                className={`flex w-full items-center justify-between rounded-2xl border px-5 py-4 text-left ${
                  voice === v.value
                    ? "border-foreground bg-surface-hover"
                    : "border-border bg-background hover:bg-surface-hover"
                }`}
              >
                <span>
                  <span className="block text-base font-semibold text-foreground">{v.name}</span>
                  <span className="block text-sm text-muted">{v.desc}</span>
                </span>
                {voice === v.value && <Icon.Check className="h-5 w-5 text-foreground" />}
              </button>
            ))}
          </div>
          <button
            onClick={beginVoiceSession}
            className="grad-brand-deep mt-auto w-full max-w-sm rounded-full py-4 text-base font-semibold text-white hover:opacity-90"
          >
            Confirm
          </button>
        </div>
      )}

      {voiceMode && voiceStage === "session" && (
        <div
          className="fixed inset-0 z-50 flex flex-col items-center justify-between bg-background px-6 py-10"
          onClick={endVoiceMode}
        >
          <div className="flex items-center gap-3" onClick={(e) => e.stopPropagation()}>
            <LogoTile className="h-7 w-7" />
            <span className="text-xl font-bold text-foreground">JARVIS</span>
            <button
              onClick={(e) => {
                e.stopPropagation();
                setVoiceStage("picker");
              }}
              className="ml-3 text-sm text-muted hover:text-foreground"
              title="Change voice"
            >
              {VOICES.find((v) => v.value === voice)?.name ?? "Voice"} ▾
            </button>
          </div>

          <div className="flex flex-col items-center gap-10" onClick={(e) => e.stopPropagation()}>
            <div className="relative flex h-44 w-44 items-center justify-center">
              <div className="orb-halo" />
              <div
                className={`orb absolute inset-4 rounded-full ${listening || speaking ? "orb-live" : "orb-idle"}`}
                role="img"
                aria-label={listening ? "Listening" : speaking ? "Speaking" : "Voice idle"}
              />
            </div>
            <p
              className={`h-16 max-w-sm text-center text-base leading-6 ${
                sttError || error ? "font-medium text-foreground" : "font-normal text-foreground"
              }`}
            >
              {sttError
                || error
                || (phase === "transcribing"
                  ? "Transcribing, one moment…"
                  : phase === "loading"
                    ? "Loading the on-device speech model (first time only, ~40 MB)…"
                    : interim
                      ? interim
                      : listening
                        ? "I'm listening, sir…"
                        : speaking
                          ? "One moment, sir…"
                          : micPaused
                            ? "Microphone paused — tap the mic to resume."
                            : "Starting the microphone…")}
            </p>
          </div>

          <div className="flex w-full items-center justify-between">
            <button
              onClick={(e) => {
                e.stopPropagation();
                setSound(muted);
              }}
              className={`flex h-14 w-14 items-center justify-center rounded-full border ${
                muted
                  ? "grad-brand-deep border-transparent text-white"
                  : "border-border bg-surface text-foreground hover:bg-surface-hover"
              }`}
              title={muted ? "Unmute spoken replies" : "Mute spoken replies"}
            >
              <Icon.Volume className="h-6 w-6" muted={muted} />
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                toggleMicPaused();
              }}
              className={`grad-brand-deep flex h-20 w-20 items-center justify-center rounded-full text-white ${micPaused ? "opacity-40" : ""}`}
              title={micPaused ? "Resume microphone" : "Mute microphone"}
            >
              <Icon.Mic className="h-8 w-8" />
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                endVoiceMode();
              }}
              className="flex h-14 w-14 items-center justify-center rounded-full border border-border bg-surface text-foreground hover:bg-surface-hover"
              title="End conversation"
            >
              <Icon.Close className="h-6 w-6" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
