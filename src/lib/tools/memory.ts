import { db } from "@/db";
import { memories } from "@/db/schema";
import { desc, eq, isNull } from "drizzle-orm";
import { embed, cosine } from "@/lib/embeddings";

/** Persist a long-term memory; stores an embedding when an embeddings model is configured. */
/* personaId: null = shared/global memory; a number = that persona's own
 * isolated memory (personas with memoryScope "own"). */
const scope = (personaId: number | null | undefined) =>
  personaId ? eq(memories.personaId, personaId) : isNull(memories.personaId);

export async function rememberMemory(
  content: string,
  source: "user" | "agent" = "agent",
  personaId: number | null = null,
) {
  const text = content.trim();
  if (!text) return { error: "Memory content was empty." };
  const embedding = (await embed([text]))?.[0] ?? null;
  await db.insert(memories).values({ content: text, source, embedding, personaId });
  return { saved: text };
}

/**
 * Search memories: semantic (cosine over stored embeddings) when embeddings are
 * available, otherwise case-insensitive substring match. Both paths also apply
 * the keyword filter when a query is present and embeddings are unavailable.
 */
export async function searchMemories(query?: string, personaId: number | null = null) {
  const q = query?.trim();
  const rows = await db
    .select()
    .from(memories)
    .where(scope(personaId))
    .orderBy(desc(memories.createdAt))
    .limit(200); // single-user scale: rank in memory

  const withEmbeddings = rows.some((r) => Array.isArray(r.embedding));
  if (q && withEmbeddings) {
    const qv = (await embed([q]))?.[0];
    if (qv) {
      return rows
        .map((r) => ({
          id: r.id,
          content: r.content,
          at: r.createdAt.toISOString(),
          score: Array.isArray(r.embedding) ? cosine(qv, r.embedding as number[]) : 0,
        }))
        .filter((r) => r.score > 0.25)
        .sort((a, b) => b.score - a.score)
        .slice(0, 20);
    }
  }
  const filtered = q ? rows.filter((r) => r.content.toLowerCase().includes(q.toLowerCase())) : rows;
  return filtered.slice(0, 20).map((r) => ({
    id: r.id,
    content: r.content,
    at: r.createdAt.toISOString(),
  }));
}

/** Most recent memories for system-prompt injection. */
export async function recentMemories(limit = 20, personaId: number | null = null): Promise<string[]> {
  const rows = await db
    .select({ content: memories.content })
    .from(memories)
    .where(scope(personaId))
    .orderBy(desc(memories.createdAt))
    .limit(limit);
  return rows.map((r) => r.content);
}
