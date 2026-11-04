"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";

type Todo = { id: number; text: string; done: boolean; createdAt: string; completedAt: string | null };
type Note = { id: number; title: string; body: string; createdAt: string };
type Memory = { id: number; content: string; source: "user" | "agent"; createdAt: string };

export default function DataPage() {
  const [todos, setTodos] = useState<Todo[] | null>(null);
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [memories, setMemories] = useState<Memory[] | null>(null);
  const [newTodo, setNewTodo] = useState("");
  const [noteTitle, setNoteTitle] = useState("");
  const [noteBody, setNoteBody] = useState("");
  const [newMemory, setNewMemory] = useState("");
  const [message, setMessage] = useState("");

  const loadAll = useCallback(async () => {
    const grab = async <T,>(url: string, key: string): Promise<T[] | null> => {
      const res = await fetch(url);
      if (!res.ok) return null;
      return ((await res.json()) as Record<string, T[]>)[key] ?? [];
    };
    setTodos(await grab<Todo>("/api/data/todos", "todos"));
    setNotes(await grab<Note>("/api/data/notes", "notes"));
    setMemories(await grab<Memory>("/api/data/memories", "memories"));
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function addTodo() {
    if (!newTodo.trim()) return;
    const res = await fetch("/api/data/todos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: newTodo }),
    });
    setMessage(res.ok ? "Todo added" : "Failed to add todo");
    setNewTodo("");
    await loadAll();
  }

  async function toggleTodo(t: Todo) {
    const res = await fetch("/api/data/todos", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: t.id, done: !t.done }),
    });
    if (!res.ok) setMessage("Failed to update todo");
    await loadAll();
  }

  async function removeTodo(id: number) {
    const res = await fetch(`/api/data/todos?id=${id}`, { method: "DELETE" });
    setMessage(res.ok ? "Todo deleted" : "Failed to delete todo");
    await loadAll();
  }

  async function addNote() {
    if (!noteTitle.trim()) return;
    const res = await fetch("/api/data/notes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: noteTitle, body: noteBody }),
    });
    setMessage(res.ok ? "Note added" : "Failed to add note");
    setNoteTitle("");
    setNoteBody("");
    await loadAll();
  }

  async function removeNote(id: number) {
    const res = await fetch(`/api/data/notes?id=${id}`, { method: "DELETE" });
    setMessage(res.ok ? "Note deleted" : "Failed to delete note");
    await loadAll();
  }

  async function addMemory() {
    if (!newMemory.trim()) return;
    const res = await fetch("/api/data/memories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: newMemory }),
    });
    setMessage(res.ok ? "Memory saved" : "Failed to save memory");
    setNewMemory("");
    await loadAll();
  }

  async function forgetMemory(id: number) {
    const res = await fetch(`/api/data/memories?id=${id}`, { method: "DELETE" });
    setMessage(res.ok ? "Memory forgotten" : "Failed to delete memory");
    await loadAll();
  }

  const card = "space-y-4 rounded-2xl border border-border bg-surface p-6";
  const heading = "text-sm font-medium text-foreground";
  const input =
    "mt-1 w-full rounded-xl border border-border bg-input px-3 py-2 text-sm outline-none focus:border-foreground";
  const pill = "rounded-full border border-border px-3 py-1.5 text-xs hover:bg-surface-hover";
  const pillAccent = "rounded-full bg-accent px-4 py-1.5 text-xs font-medium text-white hover:bg-accent-hover";

  return (
    <div className="mx-auto w-full max-w-2xl space-y-6 px-4 py-8">
      <div className="flex items-center justify-between">
        <h1 className="text-heading text-foreground">My data</h1>
        <div className="flex items-center gap-4 text-sm text-muted">
          <Link href="/" className="hover:text-foreground">
            ← Back to chat
          </Link>
          <Link href="/settings" className="hover:text-foreground">
            Settings
          </Link>
        </div>
      </div>

      <section className={card}>
        <h2 className={heading}>To-dos</h2>
        {todos === null && <p className="text-xs text-muted">Loading…</p>}
        {todos?.length === 0 && <p className="text-xs text-muted">No to-dos yet — add one below or ask JARVIS in chat.</p>}
        <div className="space-y-2">
          {todos?.map((t) => (
            <div key={t.id} className="flex items-center justify-between gap-2 rounded-xl border border-border px-3 py-2">
              <label className="flex min-w-0 items-center gap-2 text-sm text-foreground">
                <input type="checkbox" checked={t.done} onChange={() => void toggleTodo(t)} />
                <span className={`truncate ${t.done ? "text-muted line-through" : ""}`}>{t.text}</span>
              </label>
              <button onClick={() => void removeTodo(t.id)} className={`${pill} shrink-0`}>
                Delete
              </button>
            </div>
          ))}
        </div>
        <div className="flex gap-2 border-t border-border pt-3">
          <input
            value={newTodo}
            onChange={(e) => setNewTodo(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void addTodo()}
            placeholder="New to-do…"
            className={input}
          />
          <button onClick={() => void addTodo()} className={`${pillAccent} shrink-0`}>
            Add
          </button>
        </div>
      </section>

      <section className={card}>
        <h2 className={heading}>Notes</h2>
        {notes === null && <p className="text-xs text-muted">Loading…</p>}
        {notes?.length === 0 && <p className="text-xs text-muted">No notes yet.</p>}
        <div className="space-y-2">
          {notes?.map((n) => (
            <div key={n.id} className="space-y-1 rounded-xl border border-border px-3 py-2">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0 text-sm text-foreground">{n.title}</div>
                <button onClick={() => void removeNote(n.id)} className={`${pill} shrink-0`}>
                  Delete
                </button>
              </div>
              {n.body && <p className="whitespace-pre-wrap text-xs text-muted">{n.body}</p>}
            </div>
          ))}
        </div>
        <div className="space-y-2 border-t border-border pt-3">
          <input
            value={noteTitle}
            onChange={(e) => setNoteTitle(e.target.value)}
            placeholder="Note title…"
            className={input}
          />
          <textarea
            value={noteBody}
            onChange={(e) => setNoteBody(e.target.value)}
            placeholder="Note body (optional)"
            rows={2}
            className="w-full rounded-xl border border-border bg-input px-3 py-2 text-xs outline-none focus:border-foreground"
          />
          <button onClick={() => void addNote()} className={pillAccent}>
            Add note
          </button>
        </div>
      </section>

      <section className={card}>
        <h2 className={heading}>JARVIS&apos;s memory</h2>
        <p className="text-xs text-muted">
          Facts JARVIS remembers about you across conversations. Forgotten memories stop influencing replies immediately.
        </p>
        {memories === null && <p className="text-xs text-muted">Loading…</p>}
        {memories?.length === 0 && <p className="text-xs text-muted">No memories yet — tell JARVIS something about yourself, or add one below.</p>}
        <div className="space-y-2">
          {memories?.map((m) => (
            <div key={m.id} className="flex items-center justify-between gap-2 rounded-xl border border-border px-3 py-2">
              <div className="min-w-0">
                <div className="text-sm text-foreground">{m.content}</div>
                <div className="text-xs text-muted">
                  {m.source === "user" ? "added by you" : "learned by JARVIS"} ·{" "}
                  {new Date(m.createdAt).toLocaleString()}
                </div>
              </div>
              <button onClick={() => void forgetMemory(m.id)} className={`${pill} shrink-0`}>
                Forget
              </button>
            </div>
          ))}
        </div>
        <div className="flex gap-2 border-t border-border pt-3">
          <input
            value={newMemory}
            onChange={(e) => setNewMemory(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void addMemory()}
            placeholder="Teach JARVIS a fact about you…"
            className={input}
          />
          <button onClick={() => void addMemory()} className={`${pillAccent} shrink-0`}>
            Remember
          </button>
        </div>
      </section>

      {message && <p className="text-xs text-muted">{message}</p>}
    </div>
  );
}
