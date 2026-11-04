import { asc, gte } from "drizzle-orm";
import { connection } from "next/server";
import { db } from "@/db";
import { events as eventsTable } from "@/db/schema";
import { getSettings } from "@/lib/settings";
import { loadChat } from "@/lib/chatStore";
import ChatClient, { type ChatBootstrap } from "@/components/ChatClient";
import type { UIMessage } from "ai";

// Blocking dynamic route: the transcript and settings are read directly from the
// DB and rendered into the first HTML — no client fetch waterfall on load.
export const instant = false;

// Request-time data (history + settings) is read directly from the DB and
// rendered into the first HTML — no client fetch waterfall on load.
export default async function Page() {
  await connection();

  // Dead/corrupted local storage must not 500 the whole app — degrade to an
  // empty transcript with a visible banner.
  let messages: UIMessage[] = [];
  let storageError = false;
  try {
    messages = await loadChat();
  } catch {
    storageError = true;
  }
  const settings = await getSettings();

  const upcoming = await db
    .select({ title: eventsTable.title, startAt: eventsTable.startAt })
    .from(eventsTable)
    .where(gte(eventsTable.startAt, new Date().toISOString().slice(0, 16)))
    .orderBy(asc(eventsTable.startAt))
    .limit(1);
  const nextEvent = upcoming[0] ?? null;

  const bootstrap: ChatBootstrap = {
    messages,
    model: settings.model,
    visionCapable: settings.visionCapable,
    nextEvent,
    cloudStt: Boolean(settings.sttApiKey),
    storageError,
  };

  return <ChatClient bootstrap={bootstrap} />;
}
