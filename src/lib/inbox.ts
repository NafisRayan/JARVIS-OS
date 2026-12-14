import { and, desc, eq, gt, isNull, lt } from "drizzle-orm";
import { db } from "@/db";
import { inboxItems } from "@/db/schema";
import { sendPushToAll } from "@/lib/push";

/* Device inbox (OGAM Personal Mesh, adapted): clipboard text, links, images
 * and files sent from one device appear on the others (Web Push). Items
 * expire after 24 h; blobs are capped at 10 MB. */

export const INBOX_TTL_MS = 24 * 60 * 60 * 1000;
export const INBOX_MAX_BLOB = 10 * 1024 * 1024;
export const INBOX_MAX_TEXT = 100_000;

export type InboxKind = "text" | "url" | "image" | "file";

export function classifyText(text: string): InboxKind {
  return /^https?:\/\/\S+$/i.test(text.trim()) ? "url" : "text";
}

export async function purgeExpired(now = Date.now()) {
  await db.delete(inboxItems).where(lt(inboxItems.createdAt, new Date(now - INBOX_TTL_MS)));
}

export async function addInboxItem(input: {
  kind: InboxKind;
  content?: string;
  name?: string;
  mime?: string;
  blob?: Buffer | null;
  fromDeviceId?: number | null;
  fromDeviceName?: string;
}) {
  if (input.blob && input.blob.byteLength > INBOX_MAX_BLOB) throw new Error("File too large (max 10 MB)");
  const content = (input.content ?? "").slice(0, INBOX_MAX_TEXT);
  if (!content && !input.blob) throw new Error("Nothing to send");
  await purgeExpired();
  const [row] = await db
    .insert(inboxItems)
    .values({
      kind: input.kind,
      content,
      name: (input.name ?? "").slice(0, 255),
      mime: input.mime ?? "",
      blob: input.blob ?? null,
      fromDeviceId: input.fromDeviceId ?? null,
    })
    .returning({ id: inboxItems.id, kind: inboxItems.kind, createdAt: inboxItems.createdAt });
  const label = input.kind === "image" ? "Image" : input.kind === "file" ? "File" : input.kind === "url" ? "Link" : "Clipboard";
  await sendPushToAll(`${label} from ${input.fromDeviceName || "another device"}`, content.slice(0, 120) || input.name || "", {
    url: "/os#/data",
    excludeDeviceId: input.fromDeviceId ?? null,
  }).catch(() => {});
  return row;
}

export async function listInbox(limit = 20) {
  await purgeExpired();
  return db
    .select({
      id: inboxItems.id,
      kind: inboxItems.kind,
      content: inboxItems.content,
      name: inboxItems.name,
      mime: inboxItems.mime,
      fromDeviceId: inboxItems.fromDeviceId,
      createdAt: inboxItems.createdAt,
      consumedAt: inboxItems.consumedAt,
    })
    .from(inboxItems)
    .where(gt(inboxItems.createdAt, new Date(Date.now() - INBOX_TTL_MS)))
    .orderBy(desc(inboxItems.id))
    .limit(limit);
}

export async function getInboxBlob(id: number) {
  const [row] = await db.select().from(inboxItems).where(eq(inboxItems.id, id));
  return row ?? null;
}

export async function markConsumed(id: number) {
  await db.update(inboxItems).set({ consumedAt: new Date() }).where(and(eq(inboxItems.id, id), isNull(inboxItems.consumedAt)));
}

export async function deleteInboxItem(id: number) {
  return (await db.delete(inboxItems).where(eq(inboxItems.id, id)).returning()).length > 0;
}

/** Agent tool: newest items first, text only (blobs described by name). */
export async function readInbox(limit = 10, excludeDeviceId?: number | null) {
  const rows = await listInbox(limit);
  return rows
    .filter((r) => (excludeDeviceId ? r.fromDeviceId !== excludeDeviceId : true))
    .map((r) => ({
      id: r.id,
      kind: r.kind,
      content: r.content || `[${r.kind}: ${r.name}]`,
      at: r.createdAt.toISOString(),
    }));
}

