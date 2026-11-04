import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { messages, reminders } from "@/db/schema";
import { sendPushToAll } from "@/lib/push";

export type ReminderRow = {
  id: number;
  text: string;
  dueAt: string;
  fired: boolean;
};

export async function listReminders(): Promise<ReminderRow[]> {
  const rows = await db.select().from(reminders).orderBy(asc(reminders.dueAt));
  return rows.map((r) => ({
    id: r.id,
    text: r.text,
    dueAt: r.dueAt.toISOString(),
    fired: r.fired,
  }));
}

export async function addReminder(text: string, dueAt: Date): Promise<ReminderRow> {
  const [row] = await db.insert(reminders).values({ text, dueAt }).returning();
  return { id: row.id, text: row.text, dueAt: row.dueAt.toISOString(), fired: row.fired };
}

export async function deleteReminder(id: number): Promise<boolean> {
  const deleted = await db.delete(reminders).where(eq(reminders.id, id)).returning();
  return deleted.length > 0;
}

/**
 * Fire every due, not-yet-fired reminder: push notification + a chat-history
 * message. Fire-and-forget push; per-reminder errors isolated.
 */
export async function runDueReminders(): Promise<Array<{ id: number; text: string; ok: boolean }>> {
  const now = new Date();
  const due = await db
    .select()
    .from(reminders)
    .where(eq(reminders.fired, false))
    .orderBy(asc(reminders.dueAt));

  const results: Array<{ id: number; text: string; ok: boolean }> = [];
  for (const r of due) {
    if (r.dueAt.getTime() > now.getTime()) continue;
    let ok = true;
    try {
      const line = `⏰ Reminder: ${r.text}`;
      await db.insert(messages).values({ role: "assistant", content: line, parts: null });
      void sendPushToAll("JARVIS reminder", r.text).catch(() => {});
    } catch {
      ok = false;
    }
    await db.update(reminders).set({ fired: true }).where(eq(reminders.id, r.id));
    results.push({ id: r.id, text: r.text, ok });
  }
  return results;
}
