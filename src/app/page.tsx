import { asc } from "drizzle-orm";
import { connection } from "next/server";
import { db } from "@/db";
import { messages as messagesTable } from "@/db/schema";
import { getSettings } from "@/lib/settings";
import ChatClient, { type ChatBootstrap } from "@/components/ChatClient";

// Blocking dynamic route: the transcript and settings are read directly from the
// DB and rendered into the first HTML — no client fetch waterfall on load.
export const instant = false;

// Request-time data (history + settings) is read directly from the DB and
// rendered into the first HTML — no client fetch waterfall on load.
export default async function Page() {
  await connection();

  const rows = await db
    .select()
    .from(messagesTable)
    .orderBy(asc(messagesTable.id))
    .limit(200);
  const recent = rows.slice(-50).map((r) => ({ role: r.role, content: r.content }));

  const settings = await getSettings();

  const bootstrap: ChatBootstrap = {
    messages: recent,
    model: settings.model,
    visionCapable: settings.visionCapable,
  };

  return <ChatClient bootstrap={bootstrap} />;
}
