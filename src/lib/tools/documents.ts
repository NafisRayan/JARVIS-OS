import { and, eq, ilike, isNull, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { documentChunks, documents } from "@/db/schema";
import { chunkText, cosine, embed } from "@/lib/embeddings";

export type DocumentSearchResult = {
  documentId: number;
  documentName: string;
  content: string;
  score: number;
};

/** Ingest a document: chunk, embed (when available), persist document + chunks. */
export async function ingestDocument(input: {
  name: string;
  mime?: string;
  text: string;
  projectId?: number | null;
}): Promise<{ id: number; chunks: number }> {
  const chunks = chunkText(input.text);
  const embeddings = chunks.length ? await embed(chunks) : null;
  const [doc] = await db
    .insert(documents)
    .values({
      name: input.name,
      mime: input.mime || "text/plain",
      size: input.text.length,
      projectId: input.projectId ?? null,
    })
    .returning();
  if (chunks.length) {
    await db.insert(documentChunks).values(
      chunks.map((content, i) => ({
        documentId: doc.id,
        content,
        embedding: embeddings ? embeddings[i] : null,
      })),
    );
  }
  return { id: doc.id, chunks: chunks.length };
}

/**
 * Search documents. Semantic cosine top-k when query + chunk embeddings are
 * available (score > 0.2); keyword fallback (OR of terms, ranked by term
 * frequency) otherwise.
 */
/** Knowledge scope: global docs always; plus one project's docs when given. */
function docScope(projectId?: number | null): SQL | undefined {
  return projectId ? or(isNull(documents.projectId), eq(documents.projectId, projectId)) : isNull(documents.projectId);
}

export async function searchDocuments(
  query: string,
  k = 5,
  projectId: number | null = null,
): Promise<DocumentSearchResult[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const [queryVector] = (await embed([trimmed])) ?? [];
  if (queryVector) {
    const rows = await db
      .select({
        documentId: documentChunks.documentId,
        documentName: documents.name,
        content: documentChunks.content,
        embedding: documentChunks.embedding,
      })
      .from(documentChunks)
      .innerJoin(documents, eq(documents.id, documentChunks.documentId))
      .where(docScope(projectId));
    const scored = rows
      .filter((r) => Array.isArray(r.embedding))
      .map((r) => ({
        documentId: r.documentId,
        documentName: r.documentName,
        content: r.content,
        score: cosine(queryVector, r.embedding as number[]),
      }))
      .filter((r) => r.score > 0.2)
      .sort((a, b) => b.score - a.score)
      .slice(0, k);
    if (scored.length) return scored;
  }

  // Keyword fallback: OR of query terms, ranked by total term frequency in chunk.
  const terms = trimmed
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length > 0);
  if (!terms.length) return [];
  const filters = or(...terms.map((t) => ilike(documentChunks.content, `%${t}%`)));
  const rows = await db
    .select({
      documentId: documentChunks.documentId,
      documentName: documents.name,
      content: documentChunks.content,
    })
    .from(documentChunks)
    .innerJoin(documents, eq(documents.id, documentChunks.documentId))
    .where(and(filters, docScope(projectId)));
  return rows
    .map((r) => {
      const lower = r.content.toLowerCase();
      const score = terms.reduce((n, t) => n + lower.split(t).length - 1, 0);
      return { ...r, score };
    })
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, k);
}

export async function listDocuments() {
  const [docs, counts] = await Promise.all([
    db
      .select({
        id: documents.id,
        name: documents.name,
        mime: documents.mime,
        projectId: documents.projectId,
        size: documents.size,
        createdAt: documents.createdAt,
      })
      .from(documents)
      .orderBy(sql`${documents.id} desc`),
    db
      .select({ documentId: documentChunks.documentId, n: sql<number>`count(*)::int` })
      .from(documentChunks)
      .groupBy(documentChunks.documentId),
  ]);
  const countById = new Map(counts.map((c) => [c.documentId, c.n]));
  return docs.map((d) => ({ ...d, chunkCount: countById.get(d.id) ?? 0 }));
}

export async function deleteDocument(id: number) {
  const deleted = await db
    .delete(documents)
    .where(eq(documents.id, id))
    .returning({ id: documents.id });
  return deleted.length > 0;
}
