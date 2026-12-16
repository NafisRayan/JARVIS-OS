import { asc, gte } from "drizzle-orm";
import type { UIMessage } from "ai";
import { db } from "@/db";
import { events as eventsTable } from "@/db/schema";
import { getSettings } from "@/lib/settings";
import { getActiveProvider } from "@/lib/providers";
import { loadChat } from "@/lib/chatStore";

/** Data both chat UIs (/os and /basic) render into their first HTML. */
export type ChatBootstrap = {
  messages: UIMessage[];
  model: string;
  visionCapable: boolean;
  cloudStt: boolean;
  /** Storage failed to load — UI shows a banner over an empty transcript. */
  storageError: boolean;
  nextEvent: { title: string; startAt: string } | null;
};

/** Reads transcript, settings and the next calendar event at request time.
 * Dead or corrupted local storage must not 500 the page, so every read
 * degrades to empty with `storageError` set. */
export async function loadChatBootstrap(): Promise<ChatBootstrap> {
  let messages: UIMessage[] = [];
  let model = "";
  let visionCapable = false;
  let cloudStt = false;
  let storageError = false;
  try {
    messages = await loadChat();
  } catch {
    storageError = true;
  }

  // Same dead storage backs settings and events — degrade them too, or the
  // page 500s before the banner ever renders.
  try {
    const [settings, provider] = await Promise.all([getSettings(), getActiveProvider()]);
    model = provider.model;
    visionCapable = provider.visionCapable;
    cloudStt = Boolean(settings.sttApiKey);
  } catch {
    storageError = true;
  }

  let upcoming: { title: string; startAt: string }[] = [];
  if (!storageError) {
    try {
      upcoming = await db
        .select({ title: eventsTable.title, startAt: eventsTable.startAt })
        .from(eventsTable)
        .where(gte(eventsTable.startAt, new Date().toISOString().slice(0, 16)))
        .orderBy(asc(eventsTable.startAt))
        .limit(1);
    } catch {
      storageError = true;
    }
  }

  return {
    messages,
    model,
    visionCapable,
    cloudStt,
    storageError,
    nextEvent: upcoming[0] ?? null,
  };
}
