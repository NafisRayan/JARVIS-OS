import { asc } from "drizzle-orm";
import type { UIMessage } from "ai";
import { db } from "@/db";
import { messages as messagesTable } from "@/db/schema";

const HISTORY_LIMIT = 50;

/* Persistence for AI SDK UIMessages. Each row stores the full message as JSON
 * in the `parts` jsonb column plus a plain-text summary in `content` for quick
 * reads/legacy. Drizzle stringifies objects on insert and parses them on read,
 * so `parts` round-trips as an object — never stringify it manually here. */

function messageText(m: UIMessage): string {
  return m.parts
    .filter((p): p is { type: "text"; text: string } => p.type === "text")
    .map((p) => p.text)
    .join("\n")
    .slice(0, 20_000);
}

/** Rows written before the jsonb column was used correctly stored a
 * double-encoded JSON string; accept either shape defensively. */
function decodeParts(raw: unknown): UIMessage | null {
  let value = raw;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (value && typeof value === "object" && Array.isArray((value as UIMessage).parts)) {
    return value as UIMessage;
  }
  return null;
}

export async function saveChat(messages: UIMessage[]): Promise<void> {
  await db.delete(messagesTable);
  const rows = messages
    .filter((m) => m.role === "user" || m.role === "assistant")
    .slice(-HISTORY_LIMIT)
    .map((m) => ({
      role: m.role as "user" | "assistant",
      content: messageText(m),
      parts: m,
    }));
  if (rows.length) await db.insert(messagesTable).values(rows);
}

export async function loadChat(): Promise<UIMessage[]> {
  const rows = await db
    .select()
    .from(messagesTable)
    .orderBy(asc(messagesTable.id))
    .limit(200);

  return rows.slice(-HISTORY_LIMIT).map((row) => {
    const message = decodeParts(row.parts);
    if (message) return message;
    // Legacy rows (pre-AI-SDK): plain text content.
    return {
      id: `legacy-${row.id}`,
      role: row.role as "user" | "assistant",
      parts: [{ type: "text", text: row.content }],
    } satisfies UIMessage;
  });
}
