"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useVoiceOut } from "@/components/VoiceOut";
import { useVoiceInput } from "@/components/useVoiceInput";
import { useChat } from "@ai-sdk/react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { UIMessage } from "ai";
import QuizPlayer, { type QuizData } from "@/components/QuizPlayer";

type Msg = UIMessage;

type Session = { title: string; messages: Msg[] };

function firstText(m: Msg): string {
  return m.parts
    .filter((p): p is { type: "text"; text: string } => p.type === "text")
    .map((p) => p.text)
    .join(" ");
}

function groupSessions(all: Msg[]): Session[] {
  const sessions: Session[] = [];
  for (const m of all) {
    if (m.role === "user") sessions.push({ title: firstText(m).slice(0, 60), messages: [] });
    if (sessions.length) sessions[sessions.length - 1].messages.push(m);
  }
  return sessions.reverse();
}

export type ChatBootstrap = {
  messages: Msg[];
  model: string;
  visionCapable: boolean;
  nextEvent: { title: string; startAt: string } | null;
  cloudStt: boolean;
};

/* ---- Icons (inline, no emoji) ---- */
const Icon = {
  Menu: (p: { className?: string }) => (
    <svg className={p.className} viewBox="0 0 24 24" fill="currentColor">
      <path d="M3 18h18v-2H3v2zm0-5h18v-2H3v2zm0-7v2h18V6H3z" />
    </svg>
  ),
  Edit: (p: { className?: string }) => (
    <svg className={p.className} viewBox="0 0 24 24" fill="currentColor">
      <path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z" />
    </svg>
  ),
  Compose: (p: { className?: string }) => (
    <svg className={p.className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d="M12 20h9" strokeLinecap="round" />
      <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  Plus: (p: { className?: string }) => (
    <svg className={p.className} viewBox="0 0 24 24" fill="currentColor">
      <path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z" />
    </svg>
  ),
  Camera: (p: { className?: string }) => (
    <svg className={p.className} viewBox="0 0 24 24" fill="currentColor">
      <path d="M20 5h-3.2l-1.2-1.8a1 1 0 0 0-.83-.45H9.23a1 1 0 0 0-.83.45L7.2 5H4a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2zm-8 12.5A4.75 4.75 0 1 1 16.75 12.75 4.75 4.75 0 0 1 12 17.5z" />
    </svg>
  ),
  Waveform: (p: { className?: string }) => (
    <svg className={p.className} viewBox="0 0 24 24" fill="currentColor">
      <rect x="4" y="9" width="2.6" height="6" rx="1.3" />
      <rect x="10.7" y="5" width="2.6" height="14" rx="1.3" />
      <rect x="17.4" y="9" width="2.6" height="6" rx="1.3" />
    </svg>
  ),
  Mic: (p: { className?: string }) => (
    <svg className={p.className} viewBox="0 0 24 24" fill="currentColor">
      <path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2z" />
    </svg>
  ),
  ArrowUp: (p: { className?: string }) => (
    <svg className={p.className} viewBox="0 0 24 24" fill="currentColor">
      <path d="M12 4l-8 8 1.41 1.41L11 7.83V20h2V7.83l5.59 5.58L20 12l-8-8z" />
    </svg>
  ),
  Square: (p: { className?: string }) => (
    <svg className={p.className} viewBox="0 0 24 24" fill="currentColor">
      <rect x="6" y="6" width="12" height="12" rx="1.5" />
    </svg>
  ),
  Close: (p: { className?: string }) => (
    <svg className={p.className} viewBox="0 0 24 24" fill="currentColor">
      <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
    </svg>
  ),
  Copy: (p: { className?: string }) => (
    <svg className={p.className} viewBox="0 0 24 24" fill="currentColor">
      <path d="M16 1H4a2 2 0 0 0-2 2v14h2V3h12V1zm3 4H8a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2zm0 16H8V7h11v14z" />
    </svg>
  ),
  Check: (p: { className?: string }) => (
    <svg className={p.className} viewBox="0 0 24 24" fill="currentColor">
      <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z" />
    </svg>
  ),
  ThumbUp: (p: { className?: string; filled?: boolean }) => (
    <svg className={p.className} viewBox="0 0 24 24" fill={p.filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8">
      <path d="M7 10v10H4a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1h3zm0 0l4.2-7.4a1.8 1.8 0 0 1 3.3 1L13.5 9H19a2 2 0 0 1 2 2.4l-1.2 6A2 2 0 0 1 17.8 19H7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  ThumbDown: (p: { className?: string; filled?: boolean }) => (
    <svg className={p.className} viewBox="0 0 24 24" fill={p.filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8" style={{ transform: "rotate(180deg)" }}>
      <path d="M7 10v10H4a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1h3zm0 0l4.2-7.4a1.8 1.8 0 0 1 3.3 1L13.5 9H19a2 2 0 0 1 2 2.4l-1.2 6A2 2 0 0 1 17.8 19H7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  Refresh: (p: { className?: string }) => (
    <svg className={p.className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d="M20 5v5h-5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M4 19v-5h5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M6.3 9a7 7 0 0 1 11.5-2.3L20 9M4 15l2.2 2.3A7 7 0 0 0 17.7 15" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  Volume: (p: { className?: string; muted?: boolean }) => (
    <svg className={p.className} viewBox="0 0 24 24" fill="currentColor">
      {p.muted ? (
        <path d="M16.5 12A4.5 4.5 0 0 0 14 8v2.18l2.45 2.45c.03-.2.05-.41.05-.63zm2.86.66A6.5 6.5 0 0 0 20 12c0-1.77-.77-3.35-2-4.44v1.53c.62.82 1 1.83 1 2.91 0 .22-.02.44-.05.66l1.41 1.41v-.01zM4.27 3L3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25A6.47 6.47 0 0 1 13.5 18.5c-.36 0-.71-.04-1.05-.1v2.02c.34.05.69.08 1.05.08 1.62 0 3.11-.5 4.35-1.36L19.73 21 21 19.73 4.27 3zM12 4L9.91 6.09 12 8.18V4z" />
      ) : (
        <path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4zM14 3.23v2.06A7 7 0 0 1 14 19.94v2.06A9 9 0 0 0 14 3.23z" />
      )}
    </svg>
  ),
  Settings: (p: { className?: string }) => (
    <svg className={p.className} viewBox="0 0 24 24" fill="currentColor">
      <path d="M19.14 12.94a7.07 7.07 0 0 0 .05-.94 7.07 7.07 0 0 0-.05-.94l2.03-1.58a.5.5 0 0 0 .12-.64l-1.92-3.32a.5.5 0 0 0-.61-.22l-2.39.96a7.03 7.03 0 0 0-1.62-.94l-.36-2.54A.5.5 0 0 0 13.9 2h-3.8a.5.5 0 0 0-.49.42l-.36 2.54c-.59.24-1.13.56-1.62.94l-2.39-.96a.5.5 0 0 0-.61.22L2.71 8.38a.5.5 0 0 0 .12.64l2.03 1.58a7.07 7.07 0 0 0 0 1.88l-2.03 1.58a.5.5 0 0 0-.12.64l1.92 3.32c.14.24.42.34.61.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.25.42.49.42h3.8c.24 0 .44-.18.49-.42l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.23.09.47 0 .61-.22l1.92-3.32a.5.5 0 0 0-.12-.64l-2.03-1.58zM12 15.5A3.5 3.5 0 1 1 12 8.5a3.5 3.5 0 0 1 0 7z" />
    </svg>
  ),
  Quiz: (p: { className?: string }) => (
    <svg className={p.className} viewBox="0 0 24 24" fill="currentColor">
      <path d="M19 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2zm-8.7 12.6l-2.8-2.8 1.4-1.4 1.4 1.4 3.9-3.9 1.4 1.4-5.3 5.3z" />
    </svg>
  ),
  Calendar: (p: { className?: string }) => (
    <svg className={p.className} viewBox="0 0 24 24" fill="currentColor">
      <path d="M19 4h-1V2h-2v2H8V2H6v2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2zm0 16H5V10h14v10zM5 8V6h14v2H5z" />
    </svg>
  ),
  Mail: (p: { className?: string }) => (
    <svg className={p.className} viewBox="0 0 24 24" fill="currentColor">
      <path d="M20 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z" />
    </svg>
  ),
  News: (p: { className?: string }) => (
    <svg className={p.className} viewBox="0 0 24 24" fill="currentColor">
      <path d="M19 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2zm-9 14H6v-2h4v2zm0-4H6v-2h4v2zm8 4h-6v-2h6v2zm0-4h-6v-2h6v2zm0-4H6V6h12v3z" />
    </svg>
  ),
  List: (p: { className?: string }) => (
    <svg className={p.className} viewBox="0 0 24 24" fill="currentColor">
      <path d="M3 5h2V3a2 2 0 0 0-2 2zm0 8h2v-2H3v2zm4 8h2v-2H7v2zM3 9h2V7H3v2zm10-6h-2v2h2V3zm6 0v2h2a2 2 0 0 0-2-2zM5 21v-2H3a2 2 0 0 0 2 2zm-2-4h2v-2H3v2zm12 4h2v-2h-2v2zm4-18h-2v2h2V3zm0 12h2v-2h-2v2zm0 4a2 2 0 0 0 2-2h-2v2zm0-8h2v-2h-2v2zm-4 8h2v-2h-2v2zm0-16h2V3h-2v2zM9 5h2V3H9v2zM7 17h10v-2H7v2zm0-6h10V9H7v2z" />
    </svg>
  ),
  Idea: (p: { className?: string }) => (
    <svg className={p.className} viewBox="0 0 24 24" fill="currentColor">
      <path d="M9 21h6v-1H9v1zm3-19a7 7 0 0 0-4 12.74c.6.53 1 1.22 1 1.96V17h6v-.3c0-.74.4-1.43 1-1.96A7 7 0 0 0 12 2z" />
    </svg>
  ),
  Spark: (p: { className?: string }) => (
    <svg className={p.className} viewBox="0 0 24 24" fill="currentColor">
      <path d="M12 2c.6 4.8 4.2 8.4 9 9-4.8.6-8.4 4.2-9 9-.6-4.8-4.2-8.4-9-9 4.8-.6 8.4-4.2 9-9z" />
    </svg>
  ),
  Panel: (p: { className?: string }) => (
    <svg className={p.className} viewBox="0 0 24 24" fill="currentColor">
      <path d="M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5zm9 0v14h7V5h-7z" />
    </svg>
  ),
  ChevronDown: (p: { className?: string }) => (
    <svg className={p.className} viewBox="0 0 24 24" fill="currentColor">
      <path d="M7 10l5 5 5-5z" />
    </svg>
  ),
};

/* Spark mark — brand and assistant avatar. */
function LogoTile({ className }: { className?: string }) {
  return <Icon.Spark className={`shrink-0 text-link ${className ?? "h-6 w-6"}`} />;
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
};

function statusLabel(tool: string): string {
  return (STATUS_LABELS[tool] ?? "Analyzing") + "...";
}

const TEMPLATES = [
  { icon: Icon.News, title: "Latest news", subtitle: "headlines from around the world", prompt: "JARVIS, give me the latest news headlines" },
  { icon: Icon.List, title: "My to-do list", subtitle: "what's left to get done", prompt: "JARVIS, what is on my todo list?" },
  { icon: Icon.Calendar, title: "My schedule", subtitle: "upcoming events and meetings", prompt: "JARVIS, what events do I have coming up?" },
  { icon: Icon.Mail, title: "Check my email", subtitle: "recent inbox activity", prompt: "JARVIS, check my recent emails" },
  { icon: Icon.Quiz, title: "Quiz me", subtitle: "test your knowledge on any topic", prompt: "JARVIS, make me a quiz with 5 questions about world capitals" },
  { icon: Icon.Idea, title: "Explore a topic", subtitle: "dive deep into anything", prompt: "JARVIS, dive deep into how commercial aviation works" },
];

const VOICES = [
  { value: "en-GB-RyanNeural", name: "Ryan", desc: "British male — JARVIS style" },
  { value: "en-GB-SoniaNeural", name: "Sonia", desc: "British female" },
  { value: "en-US-GuyNeural", name: "Guy", desc: "American male" },
  { value: "en-US-AriaNeural", name: "Aria", desc: "American female" },
  { value: "en-IN-PrabhatNeural", name: "Prabhat", desc: "Indian male" },
  { value: "en-AU-NatashaNeural", name: "Natasha", desc: "Australian female" },
];

function timeGreeting() {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

export default function ChatClient({ bootstrap }: { bootstrap: ChatBootstrap }) {
  const [greeting, setGreeting] = useState("");
  const [input, setInput] = useState("");
  const [error, setError] = useState("");
  const visionCapable = bootstrap.visionCapable;
  const model = bootstrap.model;
  const [imageB64, setImageB64] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [railCollapsed, setRailCollapsed] = useState(false);
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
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
  const { speak, stop: stopSpeech, muted, setMuted, speaking } = useVoiceOut();

  const chat = useChat({
    id: "jarvis",
    messages: bootstrap.messages,
    onFinish: ({ message }) => {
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
    },
  });
  const { messages, sendMessage, status: chatStatus, stop: stopChat, regenerate: regenerateChat, setMessages, clearError } =
    chat;

  const streaming = chatStatus === "submitted" || chatStatus === "streaming";

  const send = useCallback(
    (text: string, image?: string | null) => {
      const trimmed = text.trim();
      if (!trimmed || streaming) return;
      stopSpeech(); // never let an old reply keep talking over a new input
      setError("");
      clearError();
      setInput("");
      setImageB64(null);
      sendMessage({
        text: trimmed,
        ...(image ? { files: [{ type: "file" as const, mediaType: "image/jpeg", url: image }] } : {}),
      });
    },
    [streaming, sendMessage, clearError, stopSpeech],
  );

  const { listening, supported, interim, error: sttError, phase, start, stop } = useVoiceInput(
    (text) => send(text),
    { cloudStt: bootstrap.cloudStt },
  );

  const scrollToBottom = useCallback(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, messages.at(-1)?.parts, scrollToBottom]);

  useEffect(() => {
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
    setMicPaused((p) => {
      if (p) start();
      else stop();
      return !p;
    });
  }, [start, stop]);

  // Hands-free loop: after JARVIS finishes speaking, listen again — unless the
  // mic errored (permission, unsupported, etc.); then wait for a manual tap.
  useEffect(() => {
    if (!voiceMode || voiceStage !== "session" || sttError || micPaused || streaming || phase !== "idle" || speaking) return;
    const t = setTimeout(() => {
      if (voiceMode && !micPaused && !sttError) start();
    }, 500);
    return () => clearTimeout(t);
  }, [voiceMode, voiceStage, sttError, micPaused, streaming, phase, speaking, start]);

  const sessions = useMemo(() => groupSessions(bootstrap.messages), [bootstrap.messages]);
  const busy = streaming || listening;
  const empty = messages.length === 0;
  // Running tool, derived from the AI SDK's streamed tool parts (input
  // streaming/available = tool executing; output-available = finished).
  const runningTool = useMemo(() => {
    if (!streaming) return "";
    const last = messages[messages.length - 1];
    if (!last || last.role !== "assistant") return "";
    const part = last.parts.find(
      (p) =>
        typeof p.type === "string" &&
        p.type.startsWith("tool-") &&
        ((p as { state?: string }).state === "input-streaming" ||
          (p as { state?: string }).state === "input-available"),
    );
    return part ? statusLabel(part.type.replace("tool-", "")) : "";
  }, [streaming, messages]);

  const canSend = input.trim().length > 0 && !streaming;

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
            <Icon.Spark className="h-6 w-6 text-link" />
            JARVIS
          </span>
        )}
      </div>
      <button
        onClick={() => {
          setMessages([]);
          setError("");
          setSidebarOpen(false);
        }}
        title="New chat"
        className={`mx-3 mt-2 flex h-10 items-center gap-3 rounded-full bg-surface px-4 text-sm font-medium text-foreground hover:bg-surface-hover ${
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
          {sessions.slice(0, 8).map((s, i) => (
            <li key={i}>
              <button
                onClick={() => {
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
          href="/settings"
          className={`flex items-center gap-3 rounded-full px-3 py-2 text-sm text-foreground hover:bg-surface-hover ${
            railCollapsed ? "md:justify-center" : ""
          }`}
          onClick={() => setSidebarOpen(false)}
        >
          <Icon.Settings className="h-5 w-5 shrink-0 text-muted" />
          {!railCollapsed && "Settings & help"}
        </Link>
      </div>
    </nav>
  );

  return (
    <div className="flex h-screen w-full overflow-hidden">
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/40 md:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}
      {sidebar}

      <div className="relative flex min-w-0 flex-1 flex-col">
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
                <div className="absolute left-0 top-full z-30 mt-2 w-64 rounded-2xl border border-border bg-surface p-2">
                  <p className="px-3 pb-1 pt-2 text-xs text-muted">Active model</p>
                  <p className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-foreground">
                    <Icon.Check className="h-4 w-4 shrink-0 text-link" />
                    <span className="truncate">{model || "Not configured"}</span>
                  </p>
                  <Link
                    href="/settings"
                    className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-foreground hover:bg-surface-hover"
                    onClick={() => setModelMenuOpen(false)}
                  >
                    <Icon.Settings className="h-4 w-4 text-muted" />
                    Change in Settings
                  </Link>
                </div>
              )}
            </div>
          </div>
          <button
            onClick={() => {
              setMessages([]);
              setError("");
            }}
            className="flex h-10 w-10 items-center justify-center rounded-full text-foreground hover:bg-surface-hover"
            title="New chat"
          >
            <Icon.Compose className="h-5 w-5" />
          </button>
        </header>

        {empty ? (
          <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-center justify-center px-4 pb-40 text-center">
            <p className="text-base text-muted">{greeting}, sir</p>
            <h2 className="text-greeting mb-6 mt-2 text-foreground">
              Hi, I&apos;m JARVIS. Where should we start?
            </h2>
            {/* context chips */}
            <div className="mb-5 flex flex-wrap gap-2">
              {bootstrap.nextEvent && (
                <button
                  onClick={() => send(`JARVIS, tell me about my upcoming event: ${bootstrap.nextEvent!.title}`)}
                  className="flex items-center gap-2 rounded-full bg-surface px-3.5 py-2 text-sm text-foreground hover:bg-surface-hover"
                >
                  <Icon.Calendar className="h-4 w-4 text-accent" />
                  {bootstrap.nextEvent.title}
                </button>
              )}
              <button
                onClick={() => send("JARVIS, check my recent emails")}
                className="flex items-center gap-2 rounded-full bg-surface px-3.5 py-2 text-sm text-foreground hover:bg-surface-hover"
              >
                <Icon.Mail className="h-4 w-4 text-accent" />
                Recent email
              </button>
            </div>
            {/* template cards */}
            <div className="grid max-w-3xl grid-cols-2 gap-3 md:grid-cols-3">
              {TEMPLATES.map((s) => (
                <button
                  key={s.title}
                  onClick={() => send(s.prompt)}
                  disabled={streaming}
                  className="flex h-36 flex-col justify-between rounded-2xl bg-surface p-4 text-left hover:bg-surface-hover disabled:opacity-50"
                >
                  <s.icon className="h-5 w-5 self-end text-muted" />
                  <span>
                    <span className="block text-base font-medium leading-5 text-foreground">{s.title}</span>
                    <span className="block text-sm font-normal leading-5 text-muted">{s.subtitle}</span>
                  </span>
                </button>
              ))}
            </div>
          </main>
        ) : (
          <main className="mx-auto w-full max-w-3xl flex-1 space-y-6 overflow-y-auto px-4 pb-44 pt-2 md:px-6">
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
                      <div className="max-w-[85%] whitespace-pre-wrap rounded-[24px] bg-bubble px-5 py-4 text-base leading-6 text-foreground">
                        {m.parts
                          .filter((p): p is { type: "file"; mediaType: string; url: string } => p.type === "file")
                          .map((p, fi) => (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img key={fi} src={p.url} alt="Attached" className="mb-3 max-h-72 w-auto rounded-xl" />
                          ))}
                        {text}
                      </div>
                      <div className={`flex items-center gap-1 ${showUserActions ? "" : "invisible"}`}>
                        <button
                          onClick={() => copy(m.id, text)}
                          className="flex h-7 w-7 items-center justify-center rounded-full text-muted hover:bg-surface-hover"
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
                  {text ? (
                    <div className="text-body text-foreground [&_a]:font-medium [&_a]:text-muted [&_a]:underline [&_h2]:mt-4 [&_h2]:text-lg [&_h2]:font-semibold [&_h3]:mt-3 [&_h3]:font-semibold [&_li]:my-1 [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:my-2 [&_strong]:font-semibold [&_ul]:list-disc [&_ul]:pl-6">
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>{text}</ReactMarkdown>
                    </div>
                  ) : (
                    <LogoTile className="h-6 w-6 animate-pulse" />
                  )}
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
                    <div className="mt-2 flex items-center gap-1">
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
                        onClick={() => regenerateChat()}
                        disabled={streaming}
                        className="flex h-8 w-8 items-center justify-center rounded-full text-muted hover:bg-surface-hover disabled:opacity-40"
                        title="Regenerate"
                      >
                        <Icon.Refresh className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
            {interim && (
              <div className="flex justify-end">
                <div className="max-w-[85%] rounded-[24px] bg-bubble px-5 py-4 text-base italic leading-6 text-muted">
                  {interim}
                </div>
              </div>
            )}
            {runningTool && (
              <div className="flex items-center gap-3 px-1">
                <LogoTile className="h-6 w-6 animate-pulse" />
<span className="text-lg font-medium text-accent">{statusLabel(runningTool)}...</span>
              </div>
            )}
            {error && (
              <p className="rounded-xl border border-border bg-surface px-4 py-2 text-sm font-medium text-foreground">
                {error}
              </p>
            )}
            <div ref={bottomRef} />
          </main>
        )}

        {/* Composer — floating over the transcript */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex justify-center px-4 pb-4">
          <div className="pointer-events-auto w-full max-w-3xl">
            {imageB64 && (
              <p className="mb-2 text-sm font-medium text-muted">Image attached ✓</p>
            )}
            <div className="flex items-center gap-2 rounded-[28px] bg-surface px-2 py-2">
              {visionCapable ? (
                <button
                  onClick={openCamera}
                  title="Share camera"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-foreground hover:bg-surface-hover"
                >
                  <Icon.Plus className="h-6 w-6" />
                </button>
              ) : (
                <span className="w-2" />
              )}
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    send(input, imageB64);
                  }
                }}
                rows={1}
                placeholder={listening ? "Listening…" : "Type @ for connectors, skills and more"}
                className="max-h-40 min-w-0 flex-1 resize-none bg-transparent py-1.5 text-base font-normal leading-6 outline-none caret-accent placeholder:text-muted"
              />
              <div className="relative hidden sm:block">
                <button
                  onClick={() => setModelMenuOpen((o) => !o)}
                  title="Model"
                  className="flex h-9 shrink-0 items-center gap-1 rounded-full px-3 text-sm text-muted hover:bg-surface-hover"
                >
                  <span className="max-w-32 truncate">{model ? model.split("/").pop() : "JARVIS"}</span>
                  <Icon.ChevronDown className="h-4 w-4" />
                </button>
                {modelMenuOpen && (
                  <div className="absolute bottom-full right-0 z-30 mb-2 w-64 rounded-2xl border border-border bg-surface p-2">
                    <p className="px-3 pb-1 pt-2 text-xs text-muted">Active model</p>
                    <p className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-foreground">
                      <Icon.Check className="h-4 w-4 shrink-0 text-link" />
                      <span className="truncate">{model || "Not configured"}</span>
                    </p>
                    <Link
                      href="/settings"
                      className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-foreground hover:bg-surface-hover"
                      onClick={() => setModelMenuOpen(false)}
                    >
                      <Icon.Settings className="h-4 w-4 text-muted" />
                      Change in Settings
                    </Link>
                  </div>
                )}
              </div>
              <button
                onClick={() => (voiceMode ? endVoiceMode() : startVoiceMode())}
                title="Voice conversation"
                aria-label="Voice conversation"
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent text-white ${
                  listening ? "animate-pulse" : "opacity-90 hover:opacity-100"
                }`}
              >
                <Icon.Mic className="h-5 w-5" />
              </button>
              {streaming ? (
                <button
                  onClick={() => stopChat()}
                  title="Stop"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent text-white hover:bg-accent-hover"
                >
                  <Icon.Square className="h-5 w-5" />
                </button>
              ) : (
                <button
                  onClick={() => send(input, imageB64)}
                  disabled={!canSend}
                  title="Send"
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white transition-colors ${
                    canSend ? "bg-accent hover:bg-accent-hover" : "bg-accent/40"
                  }`}
                >
                  <Icon.ArrowUp className="h-5 w-5" />
                </button>
              )}
            </div>
            <p className="mt-2 text-center text-[13px] text-muted">
              JARVIS can make mistakes. Draft-only email — it never sends.
            </p>
          </div>
        </div>
      </div>

      {/* Camera (live) overlay */}
      {cameraMode && (
        <div className="fixed inset-0 z-50 flex flex-col bg-black">
          <video ref={videoRef} playsInline muted className="h-full w-full object-cover" />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center gap-6 pb-10">
            {imageB64 && <p className="rounded-full bg-black/70 px-4 py-2 text-sm text-white">Frame captured ✓</p>}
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
                <div className="mt-1.5 h-3 w-3 shrink-0 rounded-lg bg-accent" />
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
              className="w-full rounded-2xl bg-accent py-4 text-base font-medium text-white hover:bg-accent-hover"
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
          <div className="mt-10 flex h-20 items-center gap-3">
            {[0, 1, 2, 3].map((n) => (
              <div
                key={n}
                className={`w-4 rounded-full bg-foreground ${listening || speaking ? "eq-bar" : ""}`}
                style={{ height: n === 1 || n === 2 ? "5rem" : "3.5rem", animationDelay: `${n * 0.15}s` }}
              />
            ))}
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
            className="mt-auto w-full max-w-sm rounded-2xl bg-accent py-4 text-base font-semibold text-white hover:bg-accent-hover"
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
            <div className="flex h-28 items-center gap-3">
              {[0, 1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="eq-bar w-4 rounded-full bg-foreground"
                  style={{
                    height: n === 1 || n === 2 ? "7rem" : "5rem",
                    animationDelay: `${n * 0.15}s`,
                    animationDuration: listening || speaking ? "0.9s" : "2.6s",
                  }}
                />
              ))}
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
                toggleMicPaused();
              }}
              className={`flex h-20 w-20 items-center justify-center rounded-full hover:bg-surface-hover ${
                micPaused ? "bg-accent-soft text-on-accent-soft hover:bg-accent-soft" : "border border-border bg-surface text-foreground"
              }`}
              title={micPaused ? "Resume microphone" : "Mute microphone"}
            >
              <Icon.Mic className="h-6 w-6" />
            </button>
            <span className="text-base font-normal text-muted">Tap anywhere to end</span>
            <button
              onClick={(e) => {
                e.stopPropagation();
                endVoiceMode();
              }}
              className="flex h-20 w-20 items-center justify-center rounded-full bg-accent text-white hover:bg-accent-hover"
              title="End conversation"
            >
              <Icon.Square className="h-6 w-6" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
