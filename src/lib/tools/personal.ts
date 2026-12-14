import { desc, eq, ilike, or } from "drizzle-orm";
import { embed, embedMany, cosineSimilarity } from "ai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { db } from "@/db";
import { notes, todos, events } from "@/db/schema";
import { getActiveProvider } from "@/lib/providers";

export async function addNote(input: { title: string; body?: string }): Promise<string> {
  const [row] = await db
    .insert(notes)
    .values({ title: input.title, body: input.body ?? "" })
    .returning();
  return JSON.stringify({ ok: true, note: { id: row.id, title: row.title } });
}

export async function searchNotes(query?: string): Promise<string> {
  const rows = query
    ? await db
        .select()
        .from(notes)
        .where(or(ilike(notes.title, `%${query}%`), ilike(notes.body, `%${query}%`)))
        .orderBy(desc(notes.createdAt))
        .limit(20)
    : await db.select().from(notes).orderBy(desc(notes.createdAt)).limit(20);

  // Semantic upgrade: if the provider offers embeddings, re-rank by cosine
  // similarity so meaning matches even when keywords don't. Falls back to the
  // keyword results on any failure (most OpenAI-compatible providers don't
  // serve /embeddings, e.g. Groq/OpenRouter).
  if (query && rows.length > 1) {
    try {
      const active = await getActiveProvider();
      const provider = createOpenAICompatible({
        name: "provider",
        baseURL: active.baseUrl,
        apiKey: active.apiKey,
      });
      const embeddingModel = provider.textEmbeddingModel("text-embedding-3-small");
      // Bounded: notes search is optional sugar — a hung embeddings endpoint
      // must not stall the whole tool call.
      const { embedding: queryEmbedding } = await embed({
        model: embeddingModel,
        value: query,
        abortSignal: AbortSignal.timeout(10_000),
      });
      const { embeddings } = await embedMany({
        model: embeddingModel,
        values: rows.map((r) => `${r.title}\n${r.body}`),
        abortSignal: AbortSignal.timeout(10_000),
      });
      const ranked = rows
        .map((row, i) => ({
          row,
          score: cosineSimilarity(queryEmbedding, embeddings[i]),
        }))
        .sort((a, b) => b.score - a.score);
      return JSON.stringify({
        count: ranked.length,
        notes: ranked.map((r) => r.row),
        relevance: ranked.map((r) => Number(r.score.toFixed(3))),
      });
    } catch {
      // provider has no embeddings endpoint — keyword results are already good
    }
  }

  return JSON.stringify({ count: rows.length, notes: rows });
}

export async function addTodo(text: string): Promise<string> {
  const [row] = await db.insert(todos).values({ text }).returning();
  return JSON.stringify({ ok: true, todo: { id: row.id, text: row.text } });
}

export async function completeTodo(id: number): Promise<string> {
  const [row] = await db
    .update(todos)
    .set({ done: true, completedAt: new Date() })
    .where(eq(todos.id, id))
    .returning();
  if (!row) return JSON.stringify({ ok: false, error: `todo ${id} not found` });
  return JSON.stringify({ ok: true, todo: { id: row.id, text: row.text, done: row.done } });
}

export async function listTodos(): Promise<string> {
  const rows = await db.select().from(todos).orderBy(desc(todos.createdAt)).limit(50);
  return JSON.stringify({
    open: rows.filter((r) => !r.done).map((r) => ({ id: r.id, text: r.text })),
    done: rows.filter((r) => r.done).map((r) => ({ id: r.id, text: r.text })),
  });
}

export async function addEvent(input: {
  title: string;
  startAt: string;
  notes?: string;
}): Promise<string> {
  const parsed = new Date(input.startAt);
  if (Number.isNaN(parsed.getTime())) {
    return JSON.stringify({
      ok: false,
      error: `invalid datetime: ${input.startAt}. Use ISO 8601, e.g. 2026-11-02T15:00`,
    });
  }
  const [row] = await db
    .insert(events)
    .values({ title: input.title, startAt: parsed.toISOString(), notes: input.notes ?? "" })
    .returning();
  return JSON.stringify({
    ok: true,
    event: { id: row.id, title: row.title, startAt: row.startAt },
  });
}

export async function listEvents(): Promise<string> {
  const rows = await db.select().from(events).orderBy(events.startAt).limit(50);
  const now = Date.now();
  return JSON.stringify({
    upcoming: rows
      .filter((r) => new Date(r.startAt).getTime() >= now)
      .map((r) => ({ id: r.id, title: r.title, startAt: r.startAt, notes: r.notes })),
    past: rows
      .filter((r) => new Date(r.startAt).getTime() < now)
      .slice(-10)
      .map((r) => ({ id: r.id, title: r.title, startAt: r.startAt })),
  });
}
