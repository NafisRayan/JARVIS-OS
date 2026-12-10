import { asc, gte } from "drizzle-orm";
import type { UIMessage } from "ai";
import { db } from "@/db";
import { events as eventsTable } from "@/db/schema";
import { getSettings } from "@/lib/settings";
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
 * Dead or corrupted local storage must not 500 the page, so the transcript
 * degrades to empty with `storageError` set. */
export async function loadChatBootstrap(): Promise<ChatBootstrap> {
  let messages: UIMessage[] = [];
  let storageError = false;
  try {
    messages = await loadChat();
  } catch {
    storageError = true;
  }

  const settings = await getSettings();

  const upcoming = storageError
    ? []
    : await db
        .select({ title: eventsTable.title, startAt: eventsTable.startAt })
        .from(eventsTable)
        .where(gte(eventsTable.startAt, new Date().toISOString().slice(0, 16)))
        .orderBy(asc(eventsTable.startAt))
        .limit(1);

  return {
    messages,
    model: settings.model,
    visionCapable: settings.visionCapable,
    cloudStt: Boolean(settings.sttApiKey),
    storageError,
    nextEvent: upcoming[0] ?? null,
  };
}
