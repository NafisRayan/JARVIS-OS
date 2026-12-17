"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useChat } from "@ai-sdk/react";
import type { UIMessage } from "ai";
import type { AgentMode } from "@/lib/jarvis-agent";
import type { ChatBootstrap } from "@/lib/bootstrap";
import { firstText, groupSessions, isImagePart, mergeHistory, type ChatSession } from "@/lib/chat-sessions";
import { useVoiceOut } from "@/hooks/useVoiceOut";
import { useVoiceInput } from "@/hooks/useVoiceInput";
import { parityChatOptions, persistTranscript, setChatContext } from "@/components/chat/parity/chat-store";
import { stampApprovals, useSendQueue, useShortcuts, useVersions, type Attachment } from "@/components/chat/parity/ChatExtras";

async function fetchFollowups(reply: string): Promise<string[]> {
  const res = await fetch("/api/followups", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ reply }),
  });
  if (!res.ok) return [];
  const data = (await res.json()) as { suggestions?: unknown };
  return Array.isArray(data.suggestions) ? data.suggestions.filter((s): s is string => typeof s === "string") : [];
}

/** All chat state for /os: transcript, composer, sessions, voice in/out. */
export function useOsChat(bootstrap: ChatBootstrap, soundOn: boolean) {
  const [mode, setMode] = useState<AgentMode>("chat");
  const [input, setInput] = useState("");
  const [image, setImage] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [followups, setFollowups] = useState<string[]>([]);
  const [history, setHistory] = useState<UIMessage[]>(bootstrap.messages);
  const followupReq = useRef(0);
  const voiceStartRef = useRef<() => void>(() => {});
  const clearVoiceErrorRef = useRef<() => void>(() => {});
  const soundRef = useRef(soundOn);
  const { speak, stop: stopSpeech } = useVoiceOut();

  useEffect(() => {
    soundRef.current = soundOn;
    if (!soundOn) stopSpeech();
  }, [soundOn, stopSpeech]);

  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const parityOpts = useMemo(() => parityChatOptions(), []);
  const chat = useChat({
    id: "jarvis-os",
    messages: bootstrap.messages,
    ...parityOpts,
    onFinish: ({ message, messages }) => {
      setHistory((h) => mergeHistory(h, messages));
      const text = firstText(message).trim();
      if (!text) return;
      // Hands-free mic mode: reopen the mic once the spoken reply ends.
      const handsFree = (() => {
        try {
          return localStorage.getItem("jarvis-mic-mode") === "handsfree";
        } catch {
          return false;
        }
      })();
      if (soundRef.current)
        speak(text)
          .then(() => {
            if (handsFree) voiceStartRef.current();
          })
          .catch(() => {});
      else if (handsFree) voiceStartRef.current();
      const req = ++followupReq.current;
      fetchFollowups(text)
        .then((s) => {
          if (req === followupReq.current) setFollowups(s);
        })
        .catch(() => {});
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
  const { messages, sendMessage, status, stop, regenerate, setMessages, clearError, addToolApprovalResponse } = chat;
  const streaming = status === "submitted" || status === "streaming";

  // Time-of-day greeting + starter chips on an empty transcript (QA-08) —
  // matches /basic so the default surface doesn't open on a dead screen.
  // Skipped when history exists or once any message arrives (e.g. right after
  // a clear-undo racing this fetch).
  useEffect(() => {
    if (bootstrap.messages.length) return;
    let cancelled = false;
    const local = new Date().toISOString();
    fetch(`/api/greeting?local=${encodeURIComponent(local)}&headlines=1`)
      .then((r) => (r.ok ? r.json() : null))
      .then((g: { text?: string } | null) => {
        if (cancelled || !g?.text) return;
        setMessages((prev) =>
          prev.length
            ? prev
            : [{ id: "greeting", role: "assistant" as const, parts: [{ type: "text" as const, text: g.text as string }] }],
        );
        setFollowups(["Latest news", "My to-do list", "My schedule", "Check my email", "Quiz me", "Explore a topic"]);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one-time mount hydration
  }, []);

  // Transcript-clear with a short undo window (matches /basic's New chat).
  const [cleared, setCleared] = useState<UIMessage[] | null>(null);
  const clearTimer = useRef<number | undefined>(undefined);
  const clearReq = useRef<Promise<unknown> | null>(null);
  useEffect(() => () => clearTimeout(clearTimer.current), []);

  const resetTransient = useCallback(() => {
    followupReq.current++;
    setFollowups([]);
    setError("");
    clearError();
  }, [clearError]);

  const send = useCallback(
    (text: string, attachment: string | null = null) => {
      const trimmed = text.trim();
      if ((!trimmed && !attachment && !attachments.length) || streaming) return;
      stopSpeech();
      clearVoiceErrorRef.current();
      resetTransient();
      // A send after a clear makes the armed undo stale — restoring would
      // clobber this message.
      setCleared(null);
      clearTimeout(clearTimer.current);
      setImage(null);
      setInput("");
      const blocks = attachments.map((a) => ({ type: "text" as const, text: a.block }));
      setAttachments([]);
      sendMessage(
        {
          parts: [
            ...(trimmed ? [{ type: "text" as const, text: trimmed }] : []),
            ...blocks,
            ...(attachment ? [{ type: "file" as const, mediaType: "image/jpeg", url: attachment }] : []),
          ],
        },
        { body: { mode } },
      );
    },
    [streaming, stopSpeech, resetTransient, sendMessage, mode, attachments],
  );

  // Mode rides in the transport body too, so approval auto-resends keep it.
  useEffect(() => {
    setChatContext({ mode });
  }, [mode]);

  // Messages typed while a reply streams are queued and sent in order.
  const queue = useSendQueue(streaming, (t) => send(t, null));
  const submit = useCallback(
    (text: string, attachment: string | null = null) => {
      if (streaming) {
        queue.enqueue(text);
        setInput("");
        return;
      }
      send(text, attachment);
    },
    [streaming, queue, send],
  );

  // Regenerate keeps earlier answers as switchable versions.
  const versions = useVersions({ messages, setMessages, regenerate, streaming });

  // Approval requests expire after 30 minutes (stamped when first seen).
  useEffect(() => {
    const stamped = stampApprovals(messages);
    if (stamped) setMessages(stamped);
  }, [messages, setMessages]);

  const editMessage = useCallback(
    (id: string) => {
      const idx = messages.findIndex((m) => m.id === id);
      if (idx < 0 || streaming) return;
      setInput(firstText(messages[idx]));
      const kept = messages.slice(0, idx);
      setMessages(kept);
      persistTranscript(kept);
    },
    [messages, setMessages, streaming],
  );
  const deleteMessage = useCallback(
    (id: string) => {
      const kept = messages.filter((m) => m.id !== id);
      setMessages(kept);
      persistTranscript(kept);
    },
    [messages, setMessages],
  );

  // Voice transcripts send immediately with whatever image is attached.
  const imageRef = useRef(image);
  const sendRef = useRef(send);
  // Latest transcript for callbacks registered before `messages` exists.
  const messagesRef = useRef<UIMessage[]>([]);
  useEffect(() => {
    imageRef.current = image;
    sendRef.current = send;
    messagesRef.current = messages;
  });
  const voice = useVoiceInput((text) => sendRef.current(text, imageRef.current), { cloudStt: bootstrap.cloudStt });
  useEffect(() => {
    clearVoiceErrorRef.current = voice.clearError;
    voiceStartRef.current = () => {
      if (!voice.listening) voice.start();
    };
  });

  const newSessionRef = useRef<() => void>(() => {});
  useShortcuts({
    streaming,
    onStop: () => void stop(),
    onNewChat: () => newSessionRef.current(),
    onFocusComposer: () => document.querySelector<HTMLTextAreaElement>("textarea[aria-label='Message']")?.focus(),
  });

  const newSession = useCallback(() => {
    if (messages.length) {
      setCleared(messages);
      clearTimeout(clearTimer.current);
      clearTimer.current = window.setTimeout(() => setCleared(null), 6000);
      // Server rows are wiped now, not lazily on the next send — otherwise a
      // reload before the next send resurrects the "cleared" transcript.
      // keepalive lets the request survive an immediate navigation. The
      // in-flight promise is kept so the undo's PATCH can sequence after it.
      clearReq.current = fetch("/api/chat", { method: "DELETE", keepalive: true }).catch(() => {});
    }
    setMessages([]);
    clearVoiceErrorRef.current();
    resetTransient();
  }, [messages, setMessages, resetTransient]);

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

  const openSession = useCallback(
    (s: ChatSession) => {
      // Opening another session invalidates the armed clear-undo.
      setCleared(null);
      clearTimeout(clearTimer.current);
      setMessages(s.messages);
      clearVoiceErrorRef.current();
      resetTransient();
    },
    [setMessages, resetTransient],
  );

  useEffect(() => {
    newSessionRef.current = newSession;
  });

  const removeSession = useCallback(
    (s: ChatSession) => {
      const ids = new Set(s.messages.map((m) => m.id));
      setHistory((h) => h.filter((m) => !ids.has(m.id)));
      if (messages.some((m) => ids.has(m.id))) setMessages(messages.filter((m) => !ids.has(m.id)));
    },
    [messages, setMessages],
  );

  const sessions = useMemo(() => groupSessions(mergeHistory(history, messages)), [history, messages]);
  const activeSessionId = messages.find((m) => m.role === "user")?.id ?? null;

  const readAloud = useCallback(
    (m: UIMessage) => {
      if (soundRef.current) speak(firstText(m)).catch(() => {});
    },
    [speak],
  );

  return {
    messages,
    streaming,
    stop,
    regenerate: versions.regenerate,
    selectVersion: versions.select,
    send: submit,
    attachments,
    setAttachments,
    queue,
    respondApproval: addToolApprovalResponse,
    editMessage,
    deleteMessage,
    clearError: () => {
      setError("");
      clearError();
      voice.clearError();
    },
    input,
    setInput,
    image,
    setImage,
    mode,
    setMode,
    error: error || voice.error || "",
    followups,
    sessions,
    activeSessionId,
    cleared,
    restoreCleared,
    newSession,
    openSession,
    removeSession,
    readAloud,
    voice,
  };
}

export type OsChat = ReturnType<typeof useOsChat>;
