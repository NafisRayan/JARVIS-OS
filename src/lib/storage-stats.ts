import { and, inArray, lt, notInArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { documentChunks, documents, films, generatedImages, generatedVideos, inboxItems, messages, videoJobs } from "@/db/schema";

/* Storage breakdown + orphan cleanup (OGAM StorageSettings). Orphans:
 * chunks whose document is gone, and generated media older than 30 days that
 * no chat message or film references. */

export const ORPHAN_AGE_MS = 30 * 24 * 60 * 60 * 1000;

const TABLES = [
  ["generated_images", generatedImages],
  ["generated_videos", generatedVideos],
  ["documents", documents],
  ["document_chunks", documentChunks],
  ["messages", messages],
  ["video_jobs", videoJobs],
  ["inbox_items", inboxItems],
  ["films", films],
] as const;

export async function tableSizes(): Promise<Array<{ table: string; rows: number; bytes: number }>> {
  const out: Array<{ table: string; rows: number; bytes: number }> = [];
  for (const [name] of TABLES) {
    try {
      const r = (await db.execute(
        sql.raw(`SELECT count(*)::int AS rows, coalesce(pg_total_relation_size('${name}'), 0)::bigint AS bytes FROM "${name}"`),
      )) as unknown as { rows?: Array<{ rows: number; bytes: string | number }> } | Array<{ rows: number; bytes: string | number }>;
      const row = Array.isArray(r) ? r[0] : r.rows?.[0];
      out.push({ table: name, rows: Number(row?.rows ?? 0), bytes: Number(row?.bytes ?? 0) });
    } catch {
      out.push({ table: name, rows: 0, bytes: 0 });
    }
  }
  return out;
}

/** Media ids referenced from message parts / films. */
async function referencedMedia(): Promise<{ images: number[]; videos: number[] }> {
  const images = new Set<number>();
  const videos = new Set<number>();
  const rows = await db.select({ parts: messages.parts, content: messages.content }).from(messages);
  for (const r of rows) {
    const text = `${r.content} ${JSON.stringify(r.parts ?? "")}`;
    for (const m of text.matchAll(/\/api\/images\/(\d+)/g)) images.add(Number(m[1]));
    for (const m of text.matchAll(/\/api\/videos\/(\d+)/g)) videos.add(Number(m[1]));
  }
  try {
    for (const f of await db.select({ scenes: films.scenes }).from(films)) {
      for (const s of (f.scenes as Array<{ videoId?: number }>) ?? []) if (s.videoId) videos.add(s.videoId);
    }
  } catch {
    /* films table missing */
  }
  return { images: [...images], videos: [...videos] };
}

export async function findOrphans(now = Date.now()) {
  const cutoff = new Date(now - ORPHAN_AGE_MS);
  const ref = await referencedMedia();
  const orphanChunks = await db
    .select({ id: documentChunks.id })
    .from(documentChunks)
    .where(sql`${documentChunks.documentId} NOT IN (SELECT id FROM documents)`);
  const imgs = await db
    .select({ id: generatedImages.id })
    .from(generatedImages)
    .where(and(lt(generatedImages.createdAt, cutoff), ref.images.length ? notInArray(generatedImages.id, ref.images) : undefined));
  const vids = await db
    .select({ id: generatedVideos.id })
    .from(generatedVideos)
    .where(and(lt(generatedVideos.createdAt, cutoff), ref.videos.length ? notInArray(generatedVideos.id, ref.videos) : undefined));
  return { chunks: orphanChunks.map((r) => r.id), images: imgs.map((r) => r.id), videos: vids.map((r) => r.id) };
}

export async function cleanupOrphans(now = Date.now()) {
  const o = await findOrphans(now);
  if (o.chunks.length) await db.delete(documentChunks).where(inArray(documentChunks.id, o.chunks));
  if (o.images.length) await db.delete(generatedImages).where(inArray(generatedImages.id, o.images));
  if (o.videos.length) await db.delete(generatedVideos).where(inArray(generatedVideos.id, o.videos));
  // expired inbox items (24 h TTL) go too
  await db.delete(inboxItems).where(lt(inboxItems.createdAt, new Date(now - 86_400_000))).catch(() => {});
  return { deleted: { chunks: o.chunks.length, images: o.images.length, videos: o.videos.length } };
}
