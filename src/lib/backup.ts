import { eq } from "drizzle-orm";
import { db } from "@/db";
import { DEFAULT_VOICE, KNOWN_VOICES } from "@/lib/voices";
import {
  events,
  memories,
  notes,
  reminders,
  settings,
  todos,
} from "@/db/schema";

/** JSON backup/restore of user data (todos, notes, memories, events, display settings).
 * Secrets (API keys, OAuth tokens, VAPID) are deliberately excluded. */

export type Backup = {
  version: 1;
  exportedAt: string;
  todos: Array<{ text: string; done: boolean }>;
  notes: Array<{ title: string; body: string }>;
  memories: Array<{ content: string; source: "user" | "agent" }>;
  events: Array<{ title: string; startAt: string; notes: string }>;
  reminders: Array<{ text: string; dueAt: string }>;
  settings: {
    baseUrl: string;
    model: string;
    ttsVoice: string;
    location: string;
    rssFeeds: string[];
    imageMode: string;
    imageModel: string;
    videoModel?: string;
    embeddingsModel: string;
  };
};

export async function exportBackup(): Promise<Backup> {
  const [todoRows, noteRows, memoryRows, eventRows, reminderRows, settingRows] = await Promise.all([
    db.select().from(todos),
    db.select().from(notes),
    db.select().from(memories),
    db.select().from(events),
    db.select().from(reminders),
    db.select().from(settings),
  ]);
  const s = settingRows[0];
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    todos: todoRows.map((r) => ({ text: r.text, done: r.done })),
    notes: noteRows.map((r) => ({ title: r.title, body: r.body })),
    memories: memoryRows.map((r) => ({ content: r.content, source: r.source as "user" | "agent" })),
    events: eventRows.map((r) => ({ title: r.title, startAt: r.startAt, notes: r.notes })),
    reminders: reminderRows.map((r) => ({ text: r.text, dueAt: r.dueAt.toISOString() })),
    settings: s
      ? {
          baseUrl: s.baseUrl,
          model: s.model,
          ttsVoice: s.ttsVoice,
          location: s.location,
          rssFeeds: JSON.parse(s.rssFeeds || "[]") as string[],
          imageMode: s.imageMode,
          imageModel: s.imageModel,
          videoModel: s.videoModel,
          embeddingsModel: s.embeddingsModel,
        }
      : {
          baseUrl: "",
          model: "",
          ttsVoice: "bm_daniel",
          location: "",
          rssFeeds: [],
          imageMode: "programmatic",
          imageModel: "",
          embeddingsModel: "",
        },
  };
}

/** Replace current user data with the backup contents. Returns row counts. */
export async function importBackup(backup: Backup): Promise<{ counts: Record<string, number> }> {
  const { apiKey } = (await db.select().from(settings))[0] ?? { apiKey: "" };
  await db.delete(todos);
  await db.delete(notes);
  await db.delete(memories);
  await db.delete(events);
  await db.delete(reminders);

  if (backup.todos?.length) {
    await db.insert(todos).values(backup.todos.map((t) => ({ text: t.text, done: !!t.done })));
  }
  if (backup.notes?.length) {
    await db.insert(notes).values(backup.notes.map((n) => ({ title: n.title, body: n.body ?? "" })));
  }
  if (backup.memories?.length) {
    await db.insert(memories).values(
      backup.memories.map((m) => ({
        content: m.content,
        source: m.source === "agent" ? ("agent" as const) : ("user" as const),
      })),
    );
  }
  if (backup.events?.length) {
    await db.insert(events).values(
      backup.events.map((e) => ({ title: e.title, startAt: e.startAt, notes: e.notes ?? "" })),
    );
  }
  if (backup.reminders?.length) {
    await db.insert(reminders).values(
      backup.reminders.map((r) => ({ text: r.text, dueAt: new Date(r.dueAt), fired: false })),
    );
  }
  if (backup.settings) {
    const s = backup.settings;
    await db
      .update(settings)
      .set({
        baseUrl: s.baseUrl ?? "",
        model: s.model ?? "",
        ttsVoice: KNOWN_VOICES.has(s.ttsVoice ?? "") ? (s.ttsVoice as string) : DEFAULT_VOICE,
        location: s.location ?? "",
        rssFeeds: JSON.stringify(Array.isArray(s.rssFeeds) ? s.rssFeeds : []),
        imageMode: s.imageMode === "model" ? "model" : "programmatic",
        imageModel: s.imageModel ?? "",
        videoModel: s.videoModel ?? "",
        embeddingsModel: s.embeddingsModel ?? "",
        apiKey, // never overwritten — secrets stay server-side
        updatedAt: new Date(),
      })
      .where(eq(settings.id, 1));
  }
  return {
    counts: {
      todos: backup.todos?.length ?? 0,
      notes: backup.notes?.length ?? 0,
      memories: backup.memories?.length ?? 0,
      events: backup.events?.length ?? 0,
      reminders: backup.reminders?.length ?? 0,
    },
  };
}

