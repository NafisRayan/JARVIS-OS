"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useVoiceOut } from "@/hooks/useVoiceOut";
import { useVoiceInput } from "@/hooks/useVoiceInput";
import { useHorizontalWheel } from "@/hooks/useHorizontalWheel";
import { useDragScroll } from "@/hooks/useDragScroll";
import { useChat } from "@ai-sdk/react";
import { parityChatOptions, persistTranscript, setChatContext, setChatKnownIds } from "@/components/chat/parity/chat-store";
import {
  AttachButtons,
  AttachmentChips,
  ContextPicker,
  GenerationParamsButton,
  QueueChips,
  stampApprovals,
  useSendQueue,
  useShortcuts,
  useVersions,
  type Attachment,
} from "@/components/chat/parity/ChatExtras";
import { GuideButton, SetupWizard, SharedSheet, useSetup } from "@/components/chat/parity/Onboarding";
import type { UIMessage } from "ai";
import type { AgentMode } from "@/lib/jarvis-agent";
import { VOICE_OPTIONS } from "@/lib/voices";
import { groupSessions, isImagePart, mergeHistory } from "@/lib/chat-sessions";
import type { ChatBootstrap } from "@/lib/bootstrap";
import { ConfirmProvider } from "@/components/chat/parity/ui";
import { ProviderSwitch } from "@/components/chat/ProviderSwitch";
import { refreshProviders } from "@/components/chat/providers-store";
import { ChatSidebar } from "./ChatSidebar";
import { Composer } from "./Composer";
import dynamic from "next/dynamic";
const CameraOverlay = dynamic(() => import("./CameraOverlay").then((m) => m.CameraOverlay), { ssr: false });
import { MessageList } from "./MessageList";
import { ModelMenu } from "./ModelMenu";
import { LogoTile, Icon } from "./icons";
import { STATUS_LABELS, TOOLS, timeGreeting } from "./config";

const VOICES = VOICE_OPTIONS;

/** /basic chat orchestrator: owns the useChat state machine, voice + camera
 * modes and the greeting screen; composes ChatSidebar / Composer /
 * MessageList / CameraOverlay / ModelMenu (mirroring os/chat's layout). */
export default function ChatView({ bootstrap }: { bootstrap: ChatBootstrap }) {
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
  // Follows the active provider profile (the header quick switch updates it).
  const [visionCapable, setVisionCapable] = useState(bootstrap.visionCapable);
  const [model, setModel] = useState(bootstrap.model);
  const [modelMenuOpen, setModelMenuOpen] = useState(false);

  const selectModel = useCallback((m: string) => {
    setModel(m);
    setModelMenuOpen(false);
    fetch("/api/models", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: m }),
    })
      .then(() => refreshProviders()) // keep the shared profile list in step
      .catch(() => {});
  }, []);
  const [imageB64, setImageB64] = useState<string | null>(null);
  const [mode, setMode] = useState<AgentMode>("chat");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [railCollapsed, setRailCollapsed] = useState(false);
  const [followups, setFollowups] = useState<string[]>([]);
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

  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const parityOpts = useMemo(() => parityChatOptions(), []);
  const [setup, reloadSetup] = useSetup();
  const [wizardClosed, setWizardClosed] = useState(false);
  const chat = useChat({
    id: "jarvis",
    messages: bootstrap.messages,
    ...parityOpts,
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
  const { messages, sendMessage, status: chatStatus, stop: stopChat, regenerate: regenerateChat, setMessages, clearError, addToolApprovalResponse } =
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
      if ((!trimmed && !image && !attachments.length) || streaming) return;
      stopSpeech(); // never let an old reply keep talking over a new input
      setError("");
      clearError();
      // A send after a clear makes the armed undo stale — restoring would
      // clobber this message.
      setCleared(null);
      clearTimeout(clearTimer.current);
      setInput("");
      setImageB64(null);
      const blocks = attachments.map((a) => ({ type: "text" as const, text: a.block }));
      setAttachments([]);
      sendMessage(
        {
          parts: [
            ...(trimmed ? [{ type: "text" as const, text: trimmed }] : []),
            ...blocks,
            ...(image ? [{ type: "file" as const, mediaType: "image/jpeg", url: image }] : []),
          ],
        },
        { body: { mode } },
      );
    },
    [streaming, sendMessage, clearError, stopSpeech, mode, attachments],
  );

  useEffect(() => {
    setChatContext({ mode });
  }, [mode]);

  // Typed while a reply streams → queued, sent in order afterwards.
  const queue = useSendQueue(streaming, (t) => send(t));
  const submit = useCallback(
    (text: string, image?: string | null) => {
      if (streaming) {
        queue.enqueue(text);
        setInput("");
        return;
      }
      send(text, image);
    },
    [streaming, queue, send],
  );
  const versions = useVersions({ messages, setMessages, regenerate: regenerateChat, streaming });
  useEffect(() => {
    const stamped = stampApprovals(messages);
    if (stamped) setMessages(stamped);
  }, [messages, setMessages]);
  useShortcuts({
    streaming,
    onStop: () => void stopChat(),
    onFocusComposer: () => composerRef.current?.focus(),
  });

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

  // Keep the server's save reconcile scoped to ids this view holds, so a save
  // from one open session can never delete rows belonging to other sessions.
  useEffect(() => {
    const chatKey = messages.find((m) => m.role === "user")?.id ?? null;
    setChatKnownIds([...new Set(messages.map((m) => m.id))], chatKey);
  }, [messages]);

  const sessions = useMemo(() => groupSessions(mergeHistory(history, messages)), [history, messages]);
  const empty = messages.length === 0;

  // Opening another session invalidates the armed clear-undo.
  const openSession = useCallback(
    (s: { messages: UIMessage[] }) => {
      setCleared(null);
      clearTimeout(clearTimer.current);
      setMessages(s.messages);
      setError("");
      setSidebarOpen(false);
    },
    [setMessages],
  );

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
  // New session never deletes anything: the previous transcript stays in the
  // DB and in Recent; only the active view resets. clearTranscript (the trash
  // button) remains the explicit destructive action with its undo window.
  const startNewSession = useCallback(() => {
    setMessages([]);
    setError("");
    setFollowups([]);
    setEditing(null);
  }, [setMessages]);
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
    const text = last.parts
      .filter((p): p is { type: "text"; text: string } => p.type === "text")
      .map((p) => p.text)
      .join(" ")
      .trim();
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

  const [shareNote, setShareNote] = useState("");
  const shareTimer = useRef<number | undefined>(undefined);
  const shareChat = useCallback(() => {
    const text = messages
      .map((m) => `${m.role === "user" ? "You" : "JARVIS"}: ${m.parts.filter((p): p is { type: "text"; text: string } => p.type === "text").map((p) => p.text).join(" ")}`)
      .join("\n\n");
    // QA-12: always surface an outcome — a swallowed share/copy looks like a
    // dead button. Clipboard fallback covers contexts without a share sheet.
    const note = (msg: string) => {
      setShareNote(msg);
      clearTimeout(shareTimer.current);
      shareTimer.current = window.setTimeout(() => setShareNote(""), 2500);
    };
    const copy = () =>
      navigator.clipboard
        ? navigator.clipboard.writeText(text).then(
            () => note("Copied to clipboard"),
            () => note("Couldn't share"),
          )
        : note("Couldn't share");
    if (navigator.share) {
      navigator.share({ title: "JARVIS conversation", text }).then(() => note("Shared"), copy);
    } else {
      copy();
    }
  }, [messages]);

  return (
    <ConfirmProvider
      panelClassName="border border-border bg-surface text-foreground shadow-xl"
      confirmClassName="bg-red-600 hover:bg-red-500"
    >
    <div className="flex h-dvh w-full overflow-hidden">
      <h1 className="sr-only">JARVIS chat</h1>
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}
      <ChatSidebar
        sessions={sessions}
        sidebarOpen={sidebarOpen}
        railCollapsed={railCollapsed}
        onToggleRail={() => setRailCollapsed((c) => !c)}
        onNewChat={() => {
          startNewSession();
          setSidebarOpen(false);
        }}
        onOpenSession={openSession}
        onClose={() => setSidebarOpen(false)}
        onDeleted={(sess) => {
          const ids = new Set(sess.messages.map((m) => m.id));
          setHistory((h) => h.filter((m) => !ids.has(m.id)));
          if (messages.some((m) => ids.has(m.id))) setMessages(messages.filter((m) => !ids.has(m.id)));
        }}
      />

      <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Top bar: hamburger, model, compose — per mockups */}
        <header className="flex items-center justify-between px-4 py-3 md:px-6">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setSidebarOpen((o) => !o)}
              className="flex h-10 w-10 items-center justify-center rounded-full text-muted hover:bg-surface-hover lg:hidden"
              data-tip="Menu"
              aria-label="Menu"
            >
              <Icon.Menu className="h-6 w-6" />
            </button>
            <div className="relative">
              <button
                onClick={() => setModelMenuOpen((o) => !o)}
                className="flex min-w-0 items-center gap-2 rounded-full px-3 py-1.5 hover:bg-surface-hover"
                data-tip="Model"
                aria-label="Model"
              >
                <LogoTile className="h-5 w-5 shrink-0" />
                <span className="text-base font-medium text-foreground">{model ? model.split("/").pop() : "JARVIS"}</span>
                <Icon.ChevronDown className="h-4 w-4 text-muted" />
              </button>
              {modelMenuOpen && (
                <ModelMenu current={model} onSelect={selectModel} onClose={() => setModelMenuOpen(false)} align="left" />
              )}
            </div>
            <ProviderSwitch
              onSwitched={(p) => {
                setModel(p.model);
                setVisionCapable(p.visionCapable);
                setError("");
              }}
              onError={setError}
              className="max-w-[10rem] truncate rounded-full border border-border bg-transparent px-3 py-1.5 text-sm text-muted outline-none hover:bg-surface-hover focus-visible:border-foreground"
              menuClassName="min-w-[220px] rounded-xl border border-border bg-surface py-1.5 text-sm text-foreground shadow-xl [&_[data-highlighted]]:bg-foreground/10"
            />
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={() => setSound(muted)}
              aria-pressed={!muted}
              data-tip={muted ? "Sound off — replies are text-only" : "Sound on — replies are spoken aloud"}
              aria-label={muted ? "Sound off — replies are text-only" : "Sound on — replies are spoken aloud"}
              className={`flex h-10 w-10 items-center justify-center rounded-full transition-colors hover:bg-surface-hover ${muted ? "text-muted" : "text-foreground"}`}
            >
              <Icon.Volume className="h-5 w-5" muted={muted} />
            </button>
            {messages.length > 0 && (
              <button
                onClick={shareChat}
                className="flex h-10 w-10 items-center justify-center rounded-full text-muted hover:bg-surface-hover"
                data-tip="Share conversation"
                aria-label="Share conversation"
              >
                <Icon.Share className="h-5 w-5" />
              </button>
            )}
            {shareNote && <span className="text-xs text-muted">{shareNote}</span>}
            <span className="flex items-center text-muted">
              <ContextPicker />
              <GuideButton />
            </span>
            <button
              onClick={clearTranscript}
              className="flex h-10 w-10 items-center justify-center rounded-full text-foreground hover:bg-surface-hover"
              data-tip="New chat"
              aria-label="New chat"
            >
              <Icon.Compose className="h-5 w-5" />
            </button>
            <Link
              href="/basic/settings"
              className="grad-brand-deep ml-1 flex h-9 w-9 items-center justify-center rounded-full text-sm font-bold text-on-brand"
              data-tip="Settings & help"
              aria-label="Settings & help"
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
              <Composer
                input={input}
                setInput={setInput}
                onSend={submit}
                streaming={streaming}
                canQueue
                hasAttachments={attachments.length > 0}
                topSlot={
                  <>
                    <QueueChips queue={queue.queue} onClear={queue.clear} />
                    <AttachmentChips items={attachments} onRemove={(i) => setAttachments(attachments.filter((_, k) => k !== i))} />
                  </>
                }
                toolsSlot={
                  <span className="flex items-center text-muted">
                    <AttachButtons onFile={(a) => setAttachments((prev) => [...prev, a])} />
                    <GenerationParamsButton />
                  </span>
                }
                onStop={() => stopChat()}
                imageB64={imageB64}
                setImageB64={setImageB64}
                visionCapable={visionCapable}
                listening={listening}
                voiceMode={voiceMode}
                onStartVoice={startVoiceMode}
                onEndVoice={endVoiceMode}
                mode={mode}
                setMode={setMode}
                openCamera={openCamera}
                composerRef={composerRef}
              />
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
                  data-tip={t.subtitle}
                  aria-label={t.subtitle}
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
                        onClick={() => openSession(s)}
                        className="flex w-full items-center gap-3 rounded-2xl px-1 py-3 text-left hover:bg-surface-hover"
                        data-tip={s.title}
                        aria-label={s.title}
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
          <MessageList
            messages={messages}
            streaming={streaming}
            toolSteps={toolSteps}
            followups={followups}
            onFollowupPick={(f) => {
              setFollowups([]);
              send(f);
            }}
            editing={editing}
            setEditing={setEditing}
            saveEdit={saveEdit}
            copy={copy}
            copiedIdx={copiedIdx}
            readAloud={readAloud}
            speakingIdx={speakingIdx}
            rate={rate}
            ratings={ratings}
            regenerate={(messageId) => versions.regenerate(messageId)}
            onSelectVersion={versions.select}
            onDelete={(id) => {
              const kept = messages.filter((x) => x.id !== id);
              setMessages(kept);
              persistTranscript(kept, messages.map((m) => m.id));
            }}
            onApprove={addToolApprovalResponse}
            onDismissError={() => {
              setError("");
              clearError();
            }}
            interim={interim}
            storageOffline={storageOffline}
            error={error}
            bottomRef={bottomRef}
          />
        )}

        {/* Composer — floating over the transcript */}
        {!empty && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex justify-center px-4 pb-4">
            <div className="pointer-events-auto w-full max-w-3xl">
              <Composer
                input={input}
                setInput={setInput}
                onSend={submit}
                streaming={streaming}
                canQueue
                hasAttachments={attachments.length > 0}
                topSlot={
                  <>
                    <QueueChips queue={queue.queue} onClear={queue.clear} />
                    <AttachmentChips items={attachments} onRemove={(i) => setAttachments(attachments.filter((_, k) => k !== i))} />
                  </>
                }
                toolsSlot={
                  <span className="flex items-center text-muted">
                    <AttachButtons onFile={(a) => setAttachments((prev) => [...prev, a])} />
                    <GenerationParamsButton />
                  </span>
                }
                onStop={() => stopChat()}
                imageB64={imageB64}
                setImageB64={setImageB64}
                visionCapable={visionCapable}
                listening={listening}
                voiceMode={voiceMode}
                onStartVoice={startVoiceMode}
                onEndVoice={endVoiceMode}
                mode={mode}
                setMode={setMode}
                openCamera={openCamera}
                composerRef={composerRef}
              />
            </div>
          </div>
        )}
      </div>

      <SharedSheet onAsk={(t) => submit(t)} onImprove={(t) => submit(`Improve this text and reply with only the improved version:\n\n${t}`)} />
      {setup?.showWizard && !wizardClosed && (
        <SetupWizard
          setup={setup}
          onClose={() => {
            setWizardClosed(true);
            void reloadSetup();
            void refreshProviders();
          }}
        />
      )}

      {/* Camera (live) overlay */}
      {cameraMode && (
        <CameraOverlay imageB64={imageB64} videoRef={videoRef} onCapture={captureAndAttach} onClose={closeCamera} />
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
              className="grad-brand-deep w-full rounded-full py-4 text-base font-medium text-on-brand hover:opacity-90"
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
            className="grad-brand-deep mt-auto w-full max-w-sm rounded-full py-4 text-base font-semibold text-on-brand hover:opacity-90"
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
              data-tip="Change voice"
              aria-label="Change voice"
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
                  ? "grad-brand-deep border-transparent text-on-brand"
                  : "border-border bg-surface text-foreground hover:bg-surface-hover"
              }`}
              data-tip={muted ? "Unmute spoken replies" : "Mute spoken replies"}
              aria-label={muted ? "Unmute spoken replies" : "Mute spoken replies"}
            >
              <Icon.Volume className="h-6 w-6" muted={muted} />
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                toggleMicPaused();
              }}
              className={`grad-brand-deep flex h-20 w-20 items-center justify-center rounded-full text-on-brand ${micPaused ? "opacity-40" : ""}`}
              data-tip={micPaused ? "Resume microphone" : "Mute microphone"}
              aria-label={micPaused ? "Resume microphone" : "Mute microphone"}
            >
              <Icon.Mic className="h-8 w-8" />
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                endVoiceMode();
              }}
              className="flex h-14 w-14 items-center justify-center rounded-full border border-border bg-surface text-foreground hover:bg-surface-hover"
              data-tip="End conversation"
              aria-label="End conversation"
            >
              <Icon.Close className="h-6 w-6" />
            </button>
          </div>
        </div>
      )}
    </div>
    </ConfirmProvider>
  );
}
