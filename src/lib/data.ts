import { asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { notes, todos } from "@/db/schema";
import { memories } from "@/db/schema";

/** Typed data access for the "My data" UI (the model-facing tools in
 * src/lib/tools/* return JSON strings; these return structured objects). */

export type TodoRow = {
  id: number;
  text: string;
  done: boolean;
  createdAt: string;
  completedAt: string | null;
};

export async function listTodos(): Promise<TodoRow[]> {
  const rows = await db.select().from(todos).orderBy(asc(todos.id));
  return rows.map((r) => ({
    id: r.id,
    text: r.text,
    done: r.done,
    createdAt: r.createdAt.toISOString(),
    completedAt: r.completedAt ? r.completedAt.toISOString() : null,
  }));
}

export async function addTodo(text: string): Promise<TodoRow> {
  const [row] = await db.insert(todos).values({ text }).returning();
  return {
    id: row.id,
    text: row.text,
    done: row.done,
    createdAt: row.createdAt.toISOString(),
    completedAt: null,
  };
}

export async function completeTodo(id: number, done: boolean): Promise<TodoRow | null> {
  const [row] = await db
    .update(todos)
    .set({ done, completedAt: done ? new Date() : null })
    .where(eq(todos.id, id))
    .returning();
  if (!row) return null;
  return {
    id: row.id,
    text: row.text,
    done: row.done,
    createdAt: row.createdAt.toISOString(),
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
  };
}

export async function deleteTodo(id: number): Promise<boolean> {
  const deleted = await db.delete(todos).where(eq(todos.id, id)).returning();
  return deleted.length > 0;
}

export type NoteRow = {
  id: number;
  title: string;
  body: string;
  createdAt: string;
};

export async function listNotes(): Promise<NoteRow[]> {
  const rows = await db.select().from(notes).orderBy(desc(notes.createdAt));
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    body: r.body,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function addNote(title: string, body: string): Promise<NoteRow> {
  const [row] = await db.insert(notes).values({ title, body }).returning();
  return { id: row.id, title: row.title, body: row.body, createdAt: row.createdAt.toISOString() };
}

export async function deleteNote(id: number): Promise<boolean> {
  const deleted = await db.delete(notes).where(eq(notes.id, id)).returning();
  return deleted.length > 0;
}

export type MemoryRow = {
  id: number;
  content: string;
  source: "user" | "agent";
  createdAt: string;
};

export async function listMemories(): Promise<MemoryRow[]> {
  const rows = await db.select().from(memories).orderBy(desc(memories.createdAt));
  return rows.map((r) => ({
    id: r.id,
    content: r.content,
    source: r.source as "user" | "agent",
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function addMemory(content: string, source: "user" | "agent" = "user"): Promise<MemoryRow> {
  const [row] = await db.insert(memories).values({ content, source }).returning();
  return {
    id: row.id,
    content: row.content,
    source: row.source as "user" | "agent",
    createdAt: row.createdAt.toISOString(),
  };
}

export async function deleteMemory(id: number): Promise<boolean> {
  const deleted = await db.delete(memories).where(eq(memories.id, id)).returning();
  return deleted.length > 0;
}

/* ---------- events (calendar) ---------- */

import { events } from "@/db/schema";

export type EventRow = {
  id: number;
  title: string;
  startAt: string;
  notes: string;
};

export async function listEvents(): Promise<EventRow[]> {
  const rows = await db.select().from(events).orderBy(asc(events.startAt));
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    startAt: r.startAt,
    notes: r.notes,
  }));
}

export async function addEvent(title: string, startAt: string, notesText = ""): Promise<EventRow> {
  const [row] = await db.insert(events).values({ title, startAt, notes: notesText }).returning();
  return { id: row.id, title: row.title, startAt: row.startAt, notes: row.notes };
}

export async function deleteEvent(id: number): Promise<boolean> {
  const deleted = await db.delete(events).where(eq(events.id, id)).returning();
  return deleted.length > 0;
}
