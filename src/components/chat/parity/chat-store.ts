"use client";

import { useSyncExternalStore } from "react";
import { DefaultChatTransport, lastAssistantMessageIsCompleteWithApprovalResponses, type UIMessage } from "ai";
import { fitImages } from "@/lib/image-budget";

/* Chat context shared across the app: the active project and persona travel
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

/** Message ids the active chat view holds (bootstrap + live merges), synced
 * from the chat view on every history/messages change and sent with each request
 * so the server's save reconcile can tell "this client dropped the id"
 * (delete) from "this client is viewing a different session" (spare). Module
 * state like ChatContext — never persisted to localStorage. */
let knownMessageIds: string[] = [];
let claimsChatKey: string | null = null;

/** Accumulating claims: ids stay claimed for the lifetime of the current
 * chat even after they scroll out of the rendered window, so window-overflow
 * rows keep getting pruned on save. A changed chat key (session switch)
 * resets the claim set — claims never leak across sessions. */
export function setChatKnownIds(ids: string[], chatKey: string | null = null) {
  if (chatKey !== claimsChatKey) {
    claimsChatKey = chatKey;
    knownMessageIds = [];
  }
  const seen = new Set(knownMessageIds);
  for (const id of ids) {
    if (!seen.has(id)) {
      seen.add(id);
      knownMessageIds.push(id);
    }
  }
  if (knownMessageIds.length > 5000) knownMessageIds = knownMessageIds.slice(-5000);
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

/** Options to spread into useChat. */
export function parityChatOptions() {
  return {
    transport: new DefaultChatTransport({
      api: "/api/chat",
      body: () => ({ ...getChatContext(), clientDevice: clientDevice(), knownIds: knownMessageIds }),
      prepareSendMessagesRequest: ({ id, messages, body, trigger, messageId }) => ({
        body: { ...body, id, messages: fitImages(messages), trigger, messageId },
      }),
    }),
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithApprovalResponses,
  };
}

/** Persist a locally edited transcript (delete / edit-truncate) so it
 * survives a reload — the server otherwise only saves at stream end.
 * `knownIds` scopes the server's reconcile to the ids the view held before
 * the edit, so dropped ids are cleaned up but other sessions' rows survive. */
export function persistTranscript(messages: UIMessage[], knownIds?: string[]) {
  void fetch("/api/chat", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages: fitImages(messages), ...(knownIds ? { knownIds } : {}) }),
  }).catch(() => {});
}
