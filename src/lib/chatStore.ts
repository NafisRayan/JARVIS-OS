import { asc } from "drizzle-orm";
import type { UIMessage } from "ai";
import { db } from "@/db";
import { messages as messagesTable } from "@/db/schema";

const HISTORY_LIMIT = 50;

/* Persistence for AI SDK UIMessages. Each row stores the full message as JSON
 * (`parts`) plus a plain-text summary in `content` for quick reads/legacy. */

function messageText(m: UIMessage): string {
  return m.parts
    .filter((p): p is { type: "text"; text: string } => p.type === "text")
    .map((p) => p.text)
    .join("\n")
    .slice(0, 20_000);
}

export async function saveChat(messages: UIMessage[]): Promise<void> {
  await db.delete(messagesTable);
  const rows = messages
    .filter((m) => m.role === "user" || m.role === "assistant")
    .slice(-HISTORY_LIMIT)
    .map((m) => ({
      role: m.role as "user" | "assistant",
      content: messageText(m),
      parts: JSON.stringify(m),
    }));
  if (rows.length) await db.insert(messagesTable).values(rows);
}

export async function loadChat(): Promise<UIMessage[]> {
  const rows = await db
    .select()
    .from(messagesTable)
    .orderBy(asc(messagesTable.id))
    .limit(200);

  return rows.slice(-HISTORY_LIMIT).map((row, i) => {
    if (row.parts) {
      try {
        return JSON.parse(String(row.parts)) as UIMessage;
      } catch {
        // fall through to legacy conversion
      }
    }
    // Legacy rows (pre-AI-SDK): plain text content.
    return {
      id: `legacy-${row.id}`,
      role: row.role as "user" | "assistant",
      parts: [{ type: "text", text: row.content }],
    } satisfies UIMessage;
  });
}
