import { asc, desc, ilike } from "drizzle-orm";
import { db } from "@/db";
import { messages as messagesTable } from "@/db/schema";

export interface HistoryResult {
  id: number;
  role: string;
  content: string;
  createdAt: Date;
}

const SEARCH_SNIPPET_LEN = 300;

export async function searchHistory(query: string, limit = 20): Promise<HistoryResult[]> {
  const q = query.trim();
  if (!q) return [];
  const rows = await db
    .select({
      id: messagesTable.id,
      role: messagesTable.role,
      content: messagesTable.content,
      createdAt: messagesTable.createdAt,
    })
    .from(messagesTable)
    .where(ilike(messagesTable.content, `%${q}%`))
    .orderBy(desc(messagesTable.id))
    .limit(limit);

  return rows.map((r) => ({
    id: r.id,
    role: r.role,
    content: r.content.slice(0, SEARCH_SNIPPET_LEN),
    createdAt: r.createdAt,
  }));
}

export interface Transcript {
  markdown: string;
  json: string;
}

export async function exportTranscript(): Promise<Transcript> {
  const rows = await db
    .select()
    .from(messagesTable)
    .orderBy(asc(messagesTable.id));

  const items = rows.map((r) => ({
    role: r.role,
    content: r.content,
    createdAt: r.createdAt.toISOString(),
  }));

  const md = [
    `# JARVIS conversation export`,
    ``,
    `_Exported ${new Date().toISOString()}_`,
    ``,
    ...rows.flatMap((r) => [
      `---`,
      ``,
      `## ${r.role} — ${r.createdAt.toISOString()}`,
      ``,
      r.content,
      ``,
    ]),
  ].join("\n");

  return { markdown: md, json: JSON.stringify(items, null, 2) };
}
