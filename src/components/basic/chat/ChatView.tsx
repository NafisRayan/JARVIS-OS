"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useVoiceOut } from "@/hooks/useVoiceOut";
import { useVoiceInput } from "@/hooks/useVoiceInput";
import { useChat } from "@ai-sdk/react";
import { toast } from "sonner";
import { parityChatOptions, persistTranscript, setChatContext, setChatKnownIds } from "@/components/chat/parity/chat-store";
import {
  AttachButtons,
  AttachmentChips,
  GenerationParamsButton,
  QueueChips,
  stampApprovals,
  useSendQueue,
  useShortcuts,
  useVersions,
  type Attachment,
} from "@/components/chat/parity/ChatExtras";
import { SetupWizard, SharedSheet, useSetup } from "@/components/chat/parity/Onboarding";
import type { UIMessage } from "ai";
import type { AgentMode } from "@/lib/jarvis-agent";
import { VOICE_OPTIONS } from "@/lib/voices";
import { groupSessions, isImagePart, mergeHistory } from "@/lib/chat-sessions";
import type { ChatBootstrap } from "@/lib/bootstrap";
import { Button } from "@/components/ui/button";
import { refreshProviders } from "@/components/chat/providers-store";
import { ChatHeader } from "./ChatHeader";
import { ChatSidebar } from "./ChatSidebar";
import { Composer } from "./Composer";
const CameraOverlay = dynamic(() => import("./CameraOverlay").then((m) => m.CameraOverlay), { ssr: false });
import { EmptyState } from "./EmptyState";
import { MessageList } from "./MessageList";
import { VoiceOverlay, type VoiceStage } from "./VoiceOverlay";
import { STATUS_LABELS, timeGreeting, type HomeTool } from "./config";

const VOICES = VOICE_OPTIONS;

/** /basic chat orchestrator: owns the useChat state machine, voice + camera
 * modes and the greeting screen; composes ChatSidebar / ChatHeader /
 * EmptyState / MessageList / Composer / overlays (mirroring os/chat's layout). */
export default function ChatView({ bootstrap }: { bootstrap: ChatBootstrap }) {
  const storageOffline = !!bootstrap.storageError;
  const [greeting, setGreeting] = useState("");
  const [input, setInput] = useState("");
  const [error, setError] = useState("");
  // Follows the active provider profile (the header quick switch updates it).
  const [visionCapable, setVisionCapable] = useState(bootstrap.visionCapable);
  const [model, setModel] = useState(bootstrap.model);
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
  const [voiceStage, setVoiceStage] = useState<VoiceStage>("session");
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

  const shareChat = useCallback(() => {
    const text = messages
      .map((m) => `${m.role === "user" ? "You" : "JARVIS"}: ${m.parts.filter((p): p is { type: "text"; text: string } => p.type === "text").map((p) => p.text).join(" ")}`)
      .join("\n\n");
    // QA-12: always surface an outcome — a swallowed share/copy looks like a
    // dead button. Clipboard fallback covers contexts without a share sheet.
    const failed = () => void toast.error("Couldn't share");
    const copy = () =>
      navigator.clipboard
        ? navigator.clipboard.writeText(text).then(
            () => void toast.success("Copied to clipboard"),
            failed,
          )
        : failed();
    if (navigator.share) {
      navigator.share({ title: "JARVIS conversation", text }).then(() => void toast.success("Shared"), copy);
    } else {
      copy();
    }
  }, [messages]);

  const pickTool = (t: HomeTool) => {
    if (t.kind === "prompt") {
      send(t.prompt);
      return;
    }
    if (t.kind === "prefill") setInput(t.prefill);
    else setMode(t.mode);
    composerRef.current?.focus();
  };

  const composer = (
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
        <>
          <AttachButtons onFile={(a) => setAttachments((prev) => [...prev, a])} />
          <GenerationParamsButton />
        </>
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
  );

  return (
    <div className="flex h-dvh w-full overflow-hidden">
      <h1 className="sr-only">JARVIS chat</h1>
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

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <ChatHeader
          model={model}
          onModelChange={setModel}
          onSwitched={(p) => {
            setModel(p.model);
            setVisionCapable(p.visionCapable);
            setError("");
          }}
          onError={setError}
          muted={muted}
          onToggleSound={() => setSound(muted)}
          onOpenSidebar={() => setSidebarOpen(true)}
          onShare={empty ? undefined : shareChat}
          onNewChat={clearTranscript}
        />
        {cleared && (
          <div role="status" className="flex items-center justify-center gap-3 px-4 pt-2 text-sm">
            Transcript cleared
            <Button variant="outline" size="sm" onClick={restoreCleared}>
              Undo
            </Button>
          </div>
        )}

        {empty ? (
          <EmptyState
            mainRef={emptyMainRef}
            greeting={greeting}
            composer={composer}
            streaming={streaming}
            onPickTool={pickTool}
            sessions={sessions}
            onOpenSession={openSession}
          />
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

        {!empty && <div className="mx-auto w-full max-w-3xl px-4 pb-4 md:px-6">{composer}</div>}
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

      {voiceMode && (
        <VoiceOverlay
          stage={voiceStage}
          setStage={setVoiceStage}
          voice={voice}
          setVoice={setVoice}
          onBegin={beginVoiceSession}
          onEnd={endVoiceMode}
          listening={listening}
          speaking={speaking}
          muted={muted}
          onToggleSound={() => setSound(muted)}
          micPaused={micPaused}
          onToggleMic={toggleMicPaused}
          error={sttError || error}
          phase={phase}
          interim={interim}
        />
      )}
    </div>
  );
}
