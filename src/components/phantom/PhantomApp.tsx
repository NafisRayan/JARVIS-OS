"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useChat } from "@ai-sdk/react";
import type { UIMessage } from "ai";
import type { AgentMode } from "@/lib/jarvis-agent";
import { useVoiceOut } from "@/components/VoiceOut";
import { useVoiceInput } from "@/components/useVoiceInput";
import TopChrome from "./TopChrome";
import Transcript from "./Transcript";
import Composer from "./Composer";
import HistoryGrid from "./HistoryGrid";
import { firstText, type Session } from "./phantomHelpers";

type Bootstrap = {
  messages: UIMessage[];
  model: string;
  visionCapable: boolean;
  cloudStt: boolean;
  storageError?: boolean;
};

export default function PhantomApp({ bootstrap }: { bootstrap: Bootstrap }) {
  const [view, setView] = useState<"grid" | "chat">("grid");
  const [mode, setMode] = useState<AgentMode>("chat");
  const [error, setError] = useState("");
  const [followups, setFollowups] = useState<string[]>([]);
  const [muted, setMuted] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const { speak, stop: stopSpeech, speaking } = useVoiceOut();

  const chat = useChat({
    id: "jarvis-phantom",
    messages: bootstrap.messages,
    onFinish: ({ message }) => {
      const text = message.parts
        .filter((p): p is { type: "text"; text: string } => p.type === "text")
        .map((p) => p.text)
        .join("\n");
      if (text.trim() && !muted) {
        speak(text).catch(() => {});
      }
    },
    onError: (e) => setError(e.message),
  });
  const { messages, sendMessage, status, stop, regenerate, setMessages, clearError } = chat;
  const streaming = status === "submitted" || status === "streaming";

  // Suggested follow-ups: fetched once a reply finishes, cleared on new input.
  const lastMessage = messages[messages.length - 1];
  useEffect(() => {
    if (streaming) return;
    const last = lastMessage;
    const text = last && last.role === "assistant" ? firstText(last).trim() : "";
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
  }, [streaming, lastMessage]);

  useEffect(() => {
    if (!streaming) return;
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [streaming, messages]);

  const send = useCallback(
    (text: string, image: string | null) => {
      const trimmed = text.trim();
      if ((!trimmed && !image) || streaming) return;
      stopSpeech();
      setError("");
      clearError();
      setFollowups([]);
      setView("chat");
      sendMessage(
        {
          text: trimmed,
          ...(image
            ? { files: [{ type: "file" as const, mediaType: "image/jpeg", url: image }] }
            : {}),
        },
        { body: { mode } },
      );
    },
    [streaming, sendMessage, clearError, stopSpeech, mode],
  );

  const openSession = useCallback(
    (session: Session) => {
      setMessages(session.messages);
      setFollowups([]);
      setView("chat");
    },
    [setMessages],
  );

  const newSession = useCallback(() => {
    setMessages([]);
    setFollowups([]);
    setError("");
    setView("chat");
  }, [setMessages]);

  const toggleMute = useCallback(() => {
    setMuted((m) => {
      if (!m) stopSpeech();
      return !m;
    });
  }, [stopSpeech]);

  // Which assistant message is currently being spoken (for the action row).
  const speakingIdx = useMemo(() => (speaking && !muted ? "active" : null), [speaking, muted]);

  return (
    <>
      <TopChrome
        model={bootstrap.model}
        view={view}
        onView={(v) => {
          setView(v);
          if (v === "chat" && messages.length === 0) newSession();
        }}
        muted={muted}
        onToggleMute={toggleMute}
      />

      {bootstrap.storageError && (
        <p className="ph-error" role="alert" style={{ margin: "14px 44px 0" }}>
          STORAGE IS OFFLINE — CHAT HISTORY UNAVAILABLE. CHECK THE SERVER OR RESET THE LOCAL DATABASE.
        </p>
      )}

      {view === "grid" ? (
        <HistoryGrid messages={messages} onOpen={openSession} onNew={newSession} />
      ) : (
        <>
          <Transcript
            messages={messages}
            streaming={streaming}
            error={error}
            followups={followups}
            speakingIdx={speakingIdx}
            onFollowup={(f) => send(f, null)}
            onRegenerate={regenerate}
            bottomRef={bottomRef}
          />
          <Composer
            mode={mode}
            onMode={setMode}
            streaming={streaming}
            cloudStt={bootstrap.cloudStt}
            onSend={send}
            onStop={stop}
          />
        </>
      )}

      {view === "chat" && messages.length === 0 && !streaming && (
        <span className="ph-grid-hint" style={{ position: "static", padding: "0 44px 16px" }}>
          NEW SESSION — ACTIVE MODEL {bootstrap.model || "UNCONFIGURED"} · MODE {mode.toUpperCase()}
        </span>
      )}
    </>
  );
}
