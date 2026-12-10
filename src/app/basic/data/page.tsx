"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";

type Todo = { id: number; text: string; done: boolean; createdAt: string; completedAt: string | null };
type Note = { id: number; title: string; body: string; createdAt: string };
type Memory = { id: number; content: string; source: "user" | "agent"; createdAt: string };
type Reminder = { id: number; text: string; dueAt: string; fired: boolean };
type Event = { id: number; title: string; startAt: string; notes: string };
type Automation = {
  id: number;
  name: string;
  whenText: string;
  thenText: string;
  enabled: boolean;
  lastCheckedAt: string | null;
  lastResult: string;
};
type HistoryHit = { id: number; role: string; content: string; createdAt: string };

export default function DataPage() {
  const [todos, setTodos] = useState<Todo[] | null>(null);
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [memories, setMemories] = useState<Memory[] | null>(null);
  const [newTodo, setNewTodo] = useState("");
  const [noteTitle, setNoteTitle] = useState("");
  const [noteBody, setNoteBody] = useState("");
  const [newMemory, setNewMemory] = useState("");
  const [message, setMessage] = useState("");
  const [reminders, setReminders] = useState<Reminder[] | null>(null);
  const [newReminder, setNewReminder] = useState("");
  const [reminderDue, setReminderDue] = useState("");
  const [events, setEvents] = useState<Event[] | null>(null);
  const [newEventTitle, setNewEventTitle] = useState("");
  const [newEventStart, setNewEventStart] = useState("");
  const [historyQuery, setHistoryQuery] = useState("");
  const [historyResults, setHistoryResults] = useState<HistoryHit[] | null>(null);
  const [historyMessage, setHistoryMessage] = useState("");
  const [rules, setRules] = useState<Automation[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [ruleName, setRuleName] = useState("");
  const [ruleWhen, setRuleWhen] = useState("");
  const [ruleThen, setRuleThen] = useState("");
  const [ruleMessage, setRuleMessage] = useState("");

  const loadAll = useCallback(async () => {
    const grab = async <T,>(url: string, key: string): Promise<T[] | null> => {
      const res = await fetch(url);
      if (!res.ok) return null;
      return ((await res.json()) as Record<string, T[]>)[key] ?? [];
    };
    // Promise.allSettled: one failing endpoint must not abort the others.
    const [todosR, notesR, memoriesR, remindersR, eventsR, rulesR] = await Promise.allSettled([
      grab<Todo>("/api/data/todos", "todos"),
      grab<Note>("/api/data/notes", "notes"),
      grab<Memory>("/api/data/memories", "memories"),
      grab<Reminder>("/api/data/reminders", "reminders"),
      grab<Event>("/api/data/events", "events"),
      grab<Automation>("/api/data/automations", "rules"),
    ]);
    setTodos(todosR.status === "fulfilled" ? todosR.value : null);
    setNotes(notesR.status === "fulfilled" ? notesR.value : null);
    setMemories(memoriesR.status === "fulfilled" ? memoriesR.value : null);
    setReminders(remindersR.status === "fulfilled" ? remindersR.value : null);
    setEvents(eventsR.status === "fulfilled" ? eventsR.value : null);
    setRules(rulesR.status === "fulfilled" ? rulesR.value : null);
    setLoadError([todosR, notesR, memoriesR, remindersR, eventsR, rulesR].some((r) => r.status === "rejected"));
  }, []);

  useEffect(() => {
    // loadAll sets state only after awaiting its fetches (async, not cascading).
    // eslint-disable-next-line react-hooks/set-state-in-effect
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

  async function addReminderNow() {
    if (!newReminder.trim() || !reminderDue) {
      setMessage("Pick a reminder text and time");
      return;
    }
    const res = await fetch("/api/data/reminders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: newReminder, dueAt: new Date(reminderDue).toISOString() }),
    });
    setMessage(res.ok ? "Reminder set" : "Failed to set reminder");
    setNewReminder("");
    await loadAll();
  }

  async function removeReminder(id: number) {
    const res = await fetch(`/api/data/reminders?id=${id}`, { method: "DELETE" });
    setMessage(res.ok ? "Reminder removed" : "Failed to remove reminder");
    await loadAll();
  }

  async function addEventNow() {
    if (!newEventTitle.trim() || !newEventStart) {
      setMessage("Pick an event title and time");
      return;
    }
    const res = await fetch("/api/data/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: newEventTitle, startAt: new Date(newEventStart).toISOString() }),
    });
    setMessage(res.ok ? "Event added" : "Failed to add event");
    setNewEventTitle("");
    setNewEventStart("");
    await loadAll();
  }

  async function removeEvent(id: number) {
    const res = await fetch(`/api/data/events?id=${id}`, { method: "DELETE" });
    setMessage(res.ok ? "Event removed" : "Failed to remove event");
    await loadAll();
  }

  async function searchHistoryNow() {
    if (!historyQuery.trim()) {
      setHistoryMessage("Type something to search for");
      return;
    }
    const res = await fetch(`/api/history/search?q=${encodeURIComponent(historyQuery)}`);
    const body = (await res.json().catch(() => null)) as { results?: HistoryHit[] } | null;
    setHistoryResults(body?.results ?? []);
    setHistoryMessage(res.ok ? `${body?.results?.length ?? 0} matches` : "Search failed");
  }

  async function runRuleNow(id: number) {
    setRuleMessage("Running…");
    const res = await fetch("/api/data/automations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, action: "run" }),
    });
    const body = (await res.json().catch(() => null)) as { result?: string; ok?: boolean } | null;
    setRuleMessage(res.ok ? `${body?.ok ? "Ran" : "No action"}: ${body?.result?.slice(0, 120)}` : "Run failed");
    await loadAll();
  }

  async function toggleRule(r: Automation) {
    const res = await fetch("/api/data/automations", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: r.id, enabled: !r.enabled }),
    });
    setRuleMessage(res.ok ? "Updated" : "Toggle failed");
    await loadAll();
  }

  async function removeRule(id: number) {
    const res = await fetch(`/api/data/automations?id=${id}`, { method: "DELETE" });
    setRuleMessage(res.ok ? "Rule removed" : "Delete failed");
    await loadAll();
  }

  async function createRule() {
    if (!ruleName.trim() || !ruleWhen.trim() || !ruleThen.trim()) {
      setRuleMessage("Fill in name, when and then");
      return;
    }
    const res = await fetch("/api/data/automations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: ruleName, whenText: ruleWhen, thenText: ruleThen }),
    });
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    setRuleMessage(res.ok ? "Rule created" : body?.error ?? "Create failed");
    if (res.ok) {
      setRuleName("");
      setRuleWhen("");
      setRuleThen("");
      await loadAll();
    }
  }

  const card = "space-y-4 rounded-2xl border border-border bg-surface p-6";
  const heading = "text-sm font-medium text-foreground";
  const input =
    "mt-1 w-full rounded-xl border border-border bg-input px-3 py-2 text-sm outline-none focus:border-foreground";
  const pill = "rounded-full border border-border px-3 py-1.5 text-xs hover:bg-surface-hover";
  const pillAccent = "rounded-full grad-brand px-4 py-1.5 text-xs font-medium text-white hover:opacity-90";

  return (
    <div className="mx-auto w-full max-w-2xl space-y-6 px-4 py-8">
      <div className="flex items-center justify-between">
        <h1 className="text-heading text-foreground">My data</h1>
        <div className="flex items-center gap-4 text-sm text-muted">
          <Link href="/basic" className="hover:text-foreground">
            ← Back to chat
          </Link>
          <Link href="/basic/settings" className="hover:text-foreground">
            Settings
          </Link>
        </div>
      </div>

      {loadError && (
        <div role="alert" className="flex items-center justify-between rounded-2xl border border-border bg-surface px-4 py-3 text-sm">
          <span className="text-muted">Some data failed to load. Your session may have expired — try logging in again.</span>
          <button
            onClick={() => void loadAll()}
            className="rounded-full bg-accent px-4 py-1.5 text-xs font-medium text-white hover:bg-accent-hover"
          >
            Retry
          </button>
        </div>
      )}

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

      <section className={card}>
        <h2 className={heading}>Reminders</h2>
        <p className="text-xs text-muted">
          One-shot reminders — JARVIS pushes a notification and posts here when due
          (a per-minute scheduler is needed for precision; Vercel&apos;s free cron checks daily).
          You can also say &quot;remind me at 5pm to…&quot; in chat.
        </p>
        {reminders === null && <p className="text-xs text-muted">Loading…</p>}
        {reminders?.length === 0 && <p className="text-xs text-muted">No reminders set.</p>}
        <div className="space-y-2">
          {reminders?.map((r) => (
            <div key={r.id} className="flex items-center justify-between gap-2 rounded-xl border border-border px-3 py-2">
              <div className="min-w-0 text-sm text-foreground">
                <span className={r.fired ? "text-muted line-through" : ""}>{r.text}</span>
                <span className="ml-2 text-xs text-muted">due {new Date(r.dueAt).toLocaleString()}{r.fired ? " · fired" : ""}</span>
              </div>
              <button onClick={() => void removeReminder(r.id)} className={`${pill} shrink-0`}>
                Delete
              </button>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-2 border-t border-border pt-3">
          <input
            value={newReminder}
            onChange={(e) => setNewReminder(e.target.value)}
            placeholder="Remind me to…"
            className="w-full min-w-40 flex-1 rounded-xl border border-border bg-input px-3 py-2 text-sm outline-none focus:border-foreground"
          />
          <input
            type="datetime-local"
            value={reminderDue}
            onChange={(e) => setReminderDue(e.target.value)}
            className="rounded-xl border border-border bg-input px-3 py-2 text-xs outline-none focus:border-foreground"
          />
          <button onClick={() => void addReminderNow()} className={`${pillAccent} shrink-0`}>
            Set
          </button>
        </div>
      </section>

      <section className={card}>
        <h2 className={heading}>Events</h2>
        <p className="text-xs text-muted">Your calendar events (Google Calendar events appear via chat, not here).</p>
        {events === null && <p className="text-xs text-muted">Loading…</p>}
        {events?.length === 0 && <p className="text-xs text-muted">No events yet.</p>}
        <div className="space-y-2">
          {events?.map((e) => (
            <div key={e.id} className="flex items-center justify-between gap-2 rounded-xl border border-border px-3 py-2">
              <div className="min-w-0 text-sm text-foreground">
                <span className="truncate">{e.title}</span>
                <span className="ml-2 text-xs text-muted">{new Date(e.startAt).toLocaleString()}</span>
              </div>
              <button onClick={() => void removeEvent(e.id)} className={`${pill} shrink-0`}>
                Delete
              </button>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-2 border-t border-border pt-3">
          <input
            value={newEventTitle}
            onChange={(e) => setNewEventTitle(e.target.value)}
            placeholder="Event title…"
            className="w-full min-w-40 flex-1 rounded-xl border border-border bg-input px-3 py-2 text-sm outline-none focus:border-foreground"
          />
          <input
            type="datetime-local"
            value={newEventStart}
            onChange={(e) => setNewEventStart(e.target.value)}
            className="rounded-xl border border-border bg-input px-3 py-2 text-xs outline-none focus:border-foreground"
          />
          <button onClick={() => void addEventNow()} className={`${pillAccent} shrink-0`}>
            Add
          </button>
        </div>
      </section>

      <section className={card}>
        <h2 className={heading}>Chat history</h2>
        <div className="flex flex-wrap gap-2">
          <input
            value={historyQuery}
            onChange={(e) => setHistoryQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void searchHistoryNow()}
            placeholder="Search past conversations…"
            className="w-full min-w-40 flex-1 rounded-xl border border-border bg-input px-3 py-2 text-sm outline-none focus:border-foreground"
          />
          <button onClick={() => void searchHistoryNow()} className={pill}>
            Search
          </button>
          <a href="/api/history/export?format=md" className={pill}>
            Export .md
          </a>
          <a href="/api/history/export?format=json" className={pill}>
            Export .json
          </a>
        </div>
        {historyResults !== null && (
          <div className="space-y-2">
            {historyResults.length === 0 && <p className="text-xs text-muted">No matches.</p>}
            {historyResults.map((h) => (
              <div key={h.id} className="rounded-xl border border-border px-3 py-2">
                <div className="text-xs text-muted">
                  {h.role} · {new Date(h.createdAt).toLocaleString()}
                </div>
                <div className="text-sm text-foreground">{h.content}</div>
              </div>
            ))}
          </div>
        )}
        {historyMessage && <p className="text-xs text-muted">{historyMessage}</p>}
      </section>

      <section className={card}>
        <h2 className={heading}>Automations</h2>
        <p className="text-xs text-muted">
          IF-THEN rules the agent evaluates on every scheduler tick (at most hourly per rule) using
          its tools — e.g. WHEN &quot;an email from AWS arrived&quot; THEN &quot;add a todo to pay it&quot;.
          Trigger them anytime with Run now.
        </p>
        {rules === null && <p className="text-xs text-muted">Loading…</p>}
        {rules?.length === 0 && <p className="text-xs text-muted">No automations yet.</p>}
        <div className="space-y-2">
          {rules?.map((r) => (
            <div key={r.id} className="space-y-1 rounded-xl border border-border px-3 py-2">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0 text-sm text-foreground">{r.name}</div>
                <div className="flex shrink-0 items-center gap-2">
                  <label className="flex items-center gap-1 text-xs text-foreground">
                    <input type="checkbox" checked={r.enabled} onChange={() => void toggleRule(r)} />
                    on
                  </label>
                  <button onClick={() => void runRuleNow(r.id)} className={pill}>
                    Run now
                  </button>
                  <button onClick={() => void removeRule(r.id)} className={pill}>
                    Delete
                  </button>
                </div>
              </div>
              <div className="text-xs text-muted">WHEN {r.whenText}</div>
              <div className="text-xs text-muted">THEN {r.thenText}</div>
              {r.lastResult && <div className="text-xs text-muted">Last: {r.lastResult.slice(0, 160)}</div>}
            </div>
          ))}
        </div>
        <div className="space-y-2 border-t border-border pt-3">
          <input
            value={ruleName}
            onChange={(e) => setRuleName(e.target.value)}
            placeholder="Rule name…"
            className={input}
          />
          <input
            value={ruleWhen}
            onChange={(e) => setRuleWhen(e.target.value)}
            placeholder="WHEN… (e.g. an unread email from AWS billing exists)"
            className={input}
          />
          <input
            value={ruleThen}
            onChange={(e) => setRuleThen(e.target.value)}
            placeholder="THEN… (e.g. add a todo to pay the invoice)"
            className={input}
          />
          <button onClick={() => void createRule()} className={pillAccent}>
            Create automation
          </button>
        </div>
        {ruleMessage && <p className="text-xs text-muted">{ruleMessage}</p>}
      </section>
    </div>
  );
}
