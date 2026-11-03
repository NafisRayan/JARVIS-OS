import { db } from "@/db";
import { memories } from "@/db/schema";
import { desc, ilike } from "drizzle-orm";

/** Persist a long-term memory. */
export async function rememberMemory(content: string, source: "user" | "agent" = "agent") {
  const text = content.trim();
  if (!text) return { error: "Memory content was empty." };
  await db.insert(memories).values({ content: text, source });
  return { saved: text };
}

/** Case-insensitive substring search over stored memories. */
export async function searchMemories(query?: string) {
  const rows = query?.trim()
    ? await db
        .select()
        .from(memories)
        .where(ilike(memories.content, `%${query.trim()}%`))
        .orderBy(desc(memories.createdAt))
        .limit(20)
    : await db.select().from(memories).orderBy(desc(memories.createdAt)).limit(20);
  return rows.map((r) => ({ id: r.id, content: r.content, at: r.createdAt.toISOString() }));
}

/** Most recent memories for system-prompt injection. */
export async function recentMemories(limit = 20): Promise<string[]> {
  const rows = await db
    .select({ content: memories.content })
    .from(memories)
    .orderBy(desc(memories.createdAt))
    .limit(limit);
  return rows.map((r) => r.content);
}
