import { asc, desc, inArray } from "drizzle-orm";
import type { UIMessage } from "ai";
import { db } from "@/db";
import { messages as messagesTable } from "@/db/schema";
import { withoutOmittedNotes } from "@/lib/image-budget";
import { stampApprovalIssuedAt, toolApprovalSecret } from "@/lib/approvals";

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

/* A transcript clear must invalidate any reconcile already in flight: the
 * "New chat" action does not stop an active stream, and its onEnd save would
 * otherwise re-insert the entire pre-clear transcript right after clearChat
 * removed it. Module state — correct for the single-instance deployment this
 * app targets (single-connection pool); multi-instance would need a DB marker. */
let clearEpoch = 0;

/** Current clear epoch. A chat request snapshots it when it starts and skips
 * its stream-end reconcile save if a clear happened meanwhile — otherwise the
 * late save would resurrect the wiped transcript. The undo PATCH is a fresh
 * request that intentionally re-persists after the clear and is unaffected. */
export function lastClearEpoch(): number {
  return clearEpoch;
}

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

export async function saveChat(messages: UIMessage[], reconcileIds?: readonly string[]): Promise<void> {
  // Server-stamp approval issuance times before persisting (S1): the HMAC
  // proves to later requests when each approval request was issued, so
  // client-supplied timestamps can never extend an approval's life.
  const stamped = stampApprovalIssuedAt(messages, toolApprovalSecret());
  const incoming = stamped
    .filter((m) => m.role === "user" || m.role === "assistant")
    // loadChat projects id-less server rows (scheduler reports, reminders) as
    // `legacy-{rowId}` for display; when the client echoes them back in a
    // later save, drop them — the preserved original row already holds them
    // and re-inserting the projection would duplicate every server report.
    .filter((m) => !m.id.startsWith("legacy-"))
    .slice(-HISTORY_LIMIT);

  const epochAtEntry = clearEpoch;
  await db.transaction(async (tx) => {
    const existing = await tx.select().from(messagesTable).orderBy(asc(messagesTable.id));

    // A clear that landed before this check wins: skip the writes. A clear
    // landing after it serializes behind this transaction on the single-
    // connection pool and wipes the rows anyway; only multi-instance
    // deployments can hit the residual gap (DB-backed epoch needed — see
    // the module comment above).
    if (epochAtEntry !== clearEpoch) return;

    const incomingIds = new Set(incoming.map((m) => m.id));
    // Reconcile scope: when the caller passes the ids its view actually holds,
    // a stored row is deletable only if the client claims it AND dropped it.
    // Clients hold one session's transcript at a time, so rows from other
    // sessions — or from before a degraded/empty bootstrap load — are spared.
    // No scope passed = legacy reconcile (undo PATCH, clear-on-save callers).
    const reconcileScope = reconcileIds ? new Set(reconcileIds) : null;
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
      // Duplicate of an earlier row, or a claimed id the transcript no longer
      // carries (edit / regenerate / window overflow). Absence alone doesn't
      // delete: with a claimed scope, ids the client never held — another
      // session's rows, or rows saved before a degraded load — are spared.
      const dropped = !incomingIds.has(id);
      const deletable = !reconcileScope || reconcileScope.has(id);
      if (knownIds.has(id) || (dropped && deletable)) {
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
      // Usually the full message is already stored; when it isn't, keep its
      // text but never the "photo left out" note.
      .flatMap((m) => withoutOmittedNotes(m) ?? [])
      .map((m) => ({
        role: m.role as "user" | "assistant",
        content: messageText(m),
        parts: m,
      }));
    if (rows.length) await tx.insert(messagesTable).values(rows);
  });
}

/** Wipe client-written transcript rows (the clear-transcript action). Server
 * rows and legacy rows survive — they were never in the client transcript.
 * Bumps the clear epoch so a reconcile save that was already on its way (a
 * stream finishing after "New chat") cannot resurrect the wiped rows. */
export async function clearChat(): Promise<void> {
  clearEpoch++;
  const existing = await db.select().from(messagesTable).orderBy(asc(messagesTable.id));
  const removeRowIds = existing.filter((row) => decodeParts(row.parts)?.id).map((row) => row.id);
  if (removeRowIds.length) {
    await db.delete(messagesTable).where(inArray(messagesTable.id, removeRowIds));
  }
}

/** Rows scanned from the tail when loading; bounds the read as server rows
 * (scheduler reports) accumulate forever. */
const SCAN_LIMIT = 1000;

export async function loadChat(): Promise<UIMessage[]> {
  // Newest-first from the tail, then reversed back to row order.
  const rows = (
    await db.select().from(messagesTable).orderBy(desc(messagesTable.id)).limit(SCAN_LIMIT)
  ).reverse();

  // Window client-authored rows to the last HISTORY_LIMIT. saveChat deletes
  // any client id the incoming transcript lacks, so the load window must be
  // computed over client rows only — otherwise server reports filling the
  // window would evict client rows the user still has and the next save
  // would permanently delete them.
  const loadedClientIds = new Set<string>();
  let seenClient = 0;
  for (let i = rows.length - 1; i >= 0; i--) {
    const decoded = decodeParts(rows[i].parts);
    if (!decoded) continue;
    if (seenClient >= HISTORY_LIMIT) continue;
    loadedClientIds.add(decoded.id);
    seenClient++;
  }

  return rows.flatMap((row) => {
    const message = decodeParts(row.parts);
    if (message) {
      // Client-authored rows outside the window are dropped; id-less decoded
      // rows are server-written and always shown.
      if (message.id && !loadedClientIds.has(message.id)) return [];
      return [message];
    }
    // Legacy rows (pre-AI-SDK): plain text content.
    return [
      {
        id: `legacy-${row.id}`,
        role: row.role as "user" | "assistant",
        parts: [{ type: "text", text: row.content }],
      } satisfies UIMessage,
    ];
  });
}
