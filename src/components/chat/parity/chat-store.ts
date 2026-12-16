"use client";

import { useSyncExternalStore } from "react";
import { DefaultChatTransport, lastAssistantMessageIsCompleteWithApprovalResponses } from "ai";

/* Chat context shared by both UIs: the active project and persona travel
 * with every /api/chat request (including automatic re-sends after a tool
 * approval), together with non-secret client device details. */

export type ChatContext = { projectId: number | null; personaId: number | null; mode?: "chat" | "research" };

const KEY = "jarvis-chat-context";
let state: ChatContext = { projectId: null, personaId: null };
let loaded = false;
const listeners = new Set<() => void>();

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<ChatContext> | null;
    if (raw) state = { projectId: raw.projectId ?? null, personaId: raw.personaId ?? null };
  } catch {
    /* ignore */
  }
}

export function getChatContext(): ChatContext {
  load();
  return state;
}

export function setChatContext(patch: Partial<ChatContext>) {
  load();
  state = { ...state, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* ignore */
  }
  listeners.forEach((l) => l());
}

export function useChatContext(): ChatContext {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    getChatContext,
    () => state,
  );
}

export function clientDevice() {
  if (typeof navigator === "undefined") return undefined;
  return {
    userAgent: navigator.userAgent.slice(0, 400),
    screen: `${window.screen.width}x${window.screen.height}`,
    language: navigator.language,
    online: navigator.onLine,
  };
}

/** Options to spread into useChat in both skins. */
export function parityChatOptions() {
  return {
    transport: new DefaultChatTransport({
      api: "/api/chat",
      body: () => ({ ...getChatContext(), clientDevice: clientDevice() }),
    }),
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithApprovalResponses,
  };
}

/** Persist a locally edited transcript (delete / edit-truncate) so it
 * survives a reload — the server otherwise only saves at stream end. */
export function persistTranscript(messages: unknown[]) {
  void fetch("/api/chat", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages }),
  }).catch(() => {});
}
