import { asc, inArray } from "drizzle-orm";
import type { UIMessage } from "ai";
import { db } from "@/db";
import { messages as messagesTable } from "@/db/schema";

const HISTORY_LIMIT = 50;

/* Persistence for AI SDK UIMessages. Each row stores the full message as JSON
 * in the `parts` jsonb column plus a plain-text summary in `content` for quick
 * reads/legacy. Drizzle stringifies objects on insert and parses them on read,
 * so `parts` round-trips as an object — never stringify it manually here. */

/* Reconcile, not replace: rows without a client id (scheduler reports,
 * reminder pushes, legacy plain-text) are written by the server and never
 * appear in the client transcript, so they are preserved across saves. Client
 * rows are matched by their AI-SDK message id — new ids are inserted, ids the
 * client dropped (edit, regenerate, clear, window overflow) are deleted. The
 * whole pass runs in one transaction, so a crash or a second concurrent tab
 * can never leave the table between a delete and its insert. */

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
  const incoming = messages
    .filter((m) => m.role === "user" || m.role === "assistant")
    .slice(-HISTORY_LIMIT);

  await db.transaction(async (tx) => {
    const existing = await tx.select().from(messagesTable).orderBy(asc(messagesTable.id));

    const incomingIds = new Set(incoming.map((m) => m.id));
    const knownIds = new Set<string>();
    const keepRowIds: number[] = [];
    const removeRowIds: number[] = [];
    for (const row of existing) {
      const id = decodeParts(row.parts)?.id;
      // No client id = server-written or legacy row — always preserved.
      if (!id) {
        keepRowIds.push(row.id);
        continue;
      }
      // Duplicate of an earlier row, or the client no longer has this id.
      if (knownIds.has(id) || !incomingIds.has(id)) {
        removeRowIds.push(row.id);
        continue;
      }
      knownIds.add(id);
      keepRowIds.push(row.id);
    }

    if (removeRowIds.length) {
      await tx.delete(messagesTable).where(inArray(messagesTable.id, removeRowIds));
    }

    const rows = incoming
      .filter((m) => !knownIds.has(m.id))
      .map((m) => ({
        role: m.role as "user" | "assistant",
        content: messageText(m),
        parts: m,
      }));
    if (rows.length) await tx.insert(messagesTable).values(rows);
  });
}

/** Wipe client-written transcript rows (the clear-transcript action). Server
 * rows and legacy rows survive — they were never in the client transcript. */
export async function clearChat(): Promise<void> {
  const existing = await db.select().from(messagesTable).orderBy(asc(messagesTable.id));
  const removeRowIds = existing.filter((row) => decodeParts(row.parts)?.id).map((row) => row.id);
  if (removeRowIds.length) {
    await db.delete(messagesTable).where(inArray(messagesTable.id, removeRowIds));
  }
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
