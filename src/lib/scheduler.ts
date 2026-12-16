import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { generateText } from "ai";
import { db } from "@/db";
import { messages, scheduledTasks } from "@/db/schema";
import { getChatModel } from "@/lib/ai";
import { synthesizeSpeech } from "@/lib/tts";
import { getSettings } from "@/lib/settings";
import { getActiveProvider } from "@/lib/providers";
import { sendPushToAll } from "@/lib/push";
import { logUsage } from "@/lib/usage";
import { fetchFeeds } from "@/lib/tools/news";
import { listTodos, listEvents, searchNotes } from "@/lib/tools/personal";
import { isConnected, listRecentEmails } from "@/lib/tools/gmail";
import { recentMemories } from "@/lib/tools/memory";

/* Minimal cron scheduler for scheduled agents ("morning digest" + "monitor").
 *
 * Cron is the standard 5-field form (minute hour day-of-month month
 * day-of-week), evaluated in UTC, supporting `*`, lists, ranges and steps
 * (`*\/15`, `1-5/2`). Day-of-month and day-of-week follow Vixie-cron
 * semantics: if both are restricted, either may match. No external dep. */

export type CronFields = {
  minutes: Set<number>; // 0-59
  hours: Set<number>; // 0-23
  doms: Set<number>; // 1-31
  months: Set<number>; // 1-12
  dows: Set<number>; // 0-6 (7 normalized to 0 = Sunday)
  domRestricted: boolean; // day-of-month field is not `*`
  dowRestricted: boolean; // day-of-week field is not `*`
};

const RANGES: Array<[number, number]> = [
  [0, 59], // minute
  [0, 23], // hour
  [1, 31], // day-of-month
  [1, 12], // month
  [0, 7], // day-of-week
];

/** Parse one cron field ("*", "5", "1-5", "5/15", "1,7,9-11/2") into a set. */
function parseField(spec: string, min: number, max: number): Set<number> | null {
  const out = new Set<number>();
  for (const part of spec.split(",")) {
    const stepMatch = part.match(/^(?:\*|(\d+)(?:-(\d+))?)(?:\/(\d+))?$/);
    if (!stepMatch) return null;
    const step = stepMatch[3] ? Number(stepMatch[3]) : 1;
    if (!Number.isInteger(step) || step < 1) return null;
    let lo = min;
    let hi = max;
    if (stepMatch[1] !== undefined) {
      lo = Number(stepMatch[1]);
      hi = stepMatch[2] !== undefined ? Number(stepMatch[2]) : stepMatch[3] ? max : lo;
    }
    if (lo < min || hi > max || lo > hi) return null;
    for (let v = lo; v <= hi; v += step) out.add(v);
  }
  return out.size ? out : null;
}

/** Parse a 5-field cron expression; returns null when invalid. */
export function parseCron(expr: string): CronFields | null {
  const fields = expr.trim().split(/\s+/);
  if (fields.length !== 5) return null;
  const sets = fields.map((f, i) => parseField(f, RANGES[i][0], RANGES[i][1]));
  if (sets.some((s) => s === null)) return null;
  const dows = new Set<number>();
  for (const d of sets[4] as Set<number>) dows.add(d === 7 ? 0 : d);
  return {
    minutes: sets[0] as Set<number>,
    hours: sets[1] as Set<number>,
    doms: sets[2] as Set<number>,
    months: sets[3] as Set<number>,
    dows,
    domRestricted: fields[2] !== "*",
    dowRestricted: fields[4] !== "*",
  };
}

function dayMatches(c: CronFields, date: Date): boolean {
  if (!c.months.has(date.getUTCMonth() + 1)) return false;
  const domOk = c.doms.has(date.getUTCDate());
  const dowOk = c.dows.has(date.getUTCDay());
  if (c.domRestricted && c.dowRestricted) return domOk || dowOk;
  if (c.domRestricted) return domOk;
  if (c.dowRestricted) return dowOk;
  return true;
}

/** Next fire time (UTC, minute precision) strictly after `after`; null if none within a year. */
export function nextCronRun(expr: string, after: Date): Date | null {
  const c = parseCron(expr);
  if (!c) return null;
  const t = new Date(Math.floor(after.getTime() / 60_000) * 60_000 + 60_000);
  const end = new Date(t.getTime() + 366 * 24 * 3600 * 1000);
  while (t <= end) {
    if (!dayMatches(c, t)) {
      // Advance to 00:00 UTC next day.
      t.setUTCDate(t.getUTCDate() + 1);
      t.setUTCHours(0, 0, 0, 0);
      continue;
    }
    if (!c.hours.has(t.getUTCHours())) {
      t.setUTCHours(t.getUTCHours() + 1, 0, 0, 0);
      continue;
    }
    if (c.minutes.has(t.getUTCMinutes())) return t;
    t.setUTCMinutes(t.getUTCMinutes() + 1, 0, 0);
  }
  return null;
}

/** A task is due when a fire time falls in (lowerBound, now] — lastRunAt when it
 * has run before, otherwise createdAt (so a never-run task fires once promptly). */
export function isDue(expr: string, lowerBound: Date, now: Date): boolean {
  const next = nextCronRun(expr, lowerBound);
  return next !== null && next.getTime() <= now.getTime();
}

export type TaskResult = { id: number; name: string; ok: boolean; result: string };

function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

function section(label: string, body: string, max = 1200): string {
  const trimmed = clip(body.trim(), max);
  return trimmed ? `\n## ${label}\n${trimmed}` : "";
}

/** Gather a plain-text snapshot of the user's world for the composer prompt. */
async function gatherContext(): Promise<string> {
  const s = await getSettings();
  const chunks: string[] = [
    `Current time: ${new Date().toUTCString()}`,
  ];

  if (s.rssFeeds.length) {
    try {
      const items = await fetchFeeds(s.rssFeeds, 12);
      chunks.push(
        section(
          "News headlines",
          items.map((i) => `- [${i.source}] ${i.title}${i.summary ? ` — ${i.summary}` : ""}`).join("\n"),
        ),
      );
    } catch {
      // feeds are best-effort
    }
  }

  try {
    const todos = JSON.parse(await listTodos()) as {
      open: Array<{ text: string }>;
      done: Array<{ text: string }>;
    };
    chunks.push(
      section(
        "Todos",
        [
          ...todos.open.map((t) => `- OPEN: ${t.text}`),
          ...todos.done.slice(-5).map((t) => `- recently done: ${t.text}`),
        ].join("\n"),
      ),
    );
  } catch {
    // best-effort
  }

  try {
    const ev = JSON.parse(await listEvents()) as {
      upcoming: Array<{ title: string; startAt: string; notes: string }>;
    };
    const now = new Date();
    const today = ev.upcoming.filter((e) => {
      const d = new Date(e.startAt);
      return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
    });
    const lines = [
      ...today.map((e) => `- TODAY ${new Date(e.startAt).toLocaleTimeString()}: ${e.title}${e.notes ? ` (${e.notes})` : ""}`),
      ...ev.upcoming.filter((e) => !today.includes(e)).slice(0, 3).map((e) => `- upcoming ${e.startAt}: ${e.title}`),
    ];
    chunks.push(section("Schedule", lines.join("\n")));
  } catch {
    // best-effort
  }

  try {
    chunks.push(section("Recent notes", await searchNotes()));
  } catch {
    // best-effort
  }

  try {
    if (await isConnected()) {
      const emails = await listRecentEmails(10);
      chunks.push(
        section("Recent email", emails.map((e) => `- From ${e.from}: ${e.subject}${e.snippet ? ` — ${e.snippet}` : ""}`).join("\n")),
      );
    }
  } catch {
    // best-effort
  }

  try {
    const mems = await recentMemories(20);
    if (mems.length) chunks.push(section("Long-term memories", mems.map((m) => `- ${m}`).join("\n")));
  } catch {
    // best-effort
  }

  return chunks.join("\n");
}

function systemPrompt(kind: "digest" | "monitor"): string {
  const base =
    "You are JARVIS, the user's AI butler. Compose a spoken-style report that could be read aloud. " +
    "Plain prose only: no markdown, no bullet points, no headings, under 250 words. " +
    "Sound calm, precise and mildly formal. Use only the data provided; never invent facts.";
  if (kind === "monitor") {
    return (
      base +
      " This is a monitor pass: compare the CURRENT STATE against the LONG-TERM MEMORIES and report " +
      "only noteworthy changes or deltas (new or completed todos, upcoming events, notable news, new email). " +
      "If nothing meaningful has changed, say so in a sentence or two."
    );
  }
  return base + " This is a scheduled briefing: cover the highlights of each data section naturally.";
}

async function executeTask(task: {
  id: number;
  name: string;
  kind: "digest" | "monitor";
  prompt: string;
}): Promise<string> {
  const context = await gatherContext();
  const model = await getChatModel();
  const startedAt = Date.now();
  const gen = await generateText({
    model,
    system: systemPrompt(task.kind),
    prompt: clip(`Scheduled task: ${task.name}\n\nCurrent state:\n${context}${task.prompt ? `\n\nExtra instructions from the user:\n${task.prompt}` : ""}`, 12_000),
  });
  // Best-effort usage telemetry for this task's generate call.
  try {
    const { model: activeModel } = await getActiveProvider();
    await logUsage({
      route: `task:${task.name}`,
      model: activeModel,
      promptTokens: gen.totalUsage.inputTokens ?? 0,
      completionTokens: gen.totalUsage.outputTokens ?? 0,
      durationMs: Date.now() - startedAt,
    });
  } catch {
    // telemetry never breaks the task
  }
  const report = gen.text.trim() || "No report was produced.";
  // Audio briefing: synthesize the report so the user can play it; best-effort.
  let lastAudio: string | null = null;
  try {
    // WAV is ~48KB/s — cap the spoken digest (~2 min) so last_audio stays sane.
    const wav = await synthesizeSpeech(report.slice(0, 2400));
    lastAudio = wav.toString("base64");
  } catch {
    // TTS unavailable (offline, blocked) — text-only report still stands
  }
  await db
    .update(scheduledTasks)
    .set({ lastRunAt: new Date(), lastResult: report, lastAudio })
    .where(eq(scheduledTasks.id, task.id));
  // Surface the report in chat history (legacy-style row; loadChat renders it).
  await db.insert(messages).values({ role: "assistant", content: report, parts: null });
  return report;
}

/** Run one task now; never throws — failures land in lastResult. */
export async function runTask(id: number): Promise<TaskResult> {
  const rows = await db.select().from(scheduledTasks).where(eq(scheduledTasks.id, id));
  const task = rows[0];
  if (!task) return { id, name: `#${id}`, ok: false, result: "Task not found." };
  try {
    const result = await executeTask(task);
    // Notify via Web Push; must never affect the task result.
    void sendPushToAll(`JARVIS: ${task.name}`, result.slice(0, 140)).catch(() => {});
    return { id: task.id, name: task.name, ok: true, result };
  } catch (err) {
    const result = `Error: ${err instanceof Error ? err.message : String(err)}`;
    // Record the failure but still advance lastRunAt so a failing task does not
    // re-fire on every cron poll; it waits for its next schedule slot.
    await db
      .update(scheduledTasks)
      .set({ lastRunAt: new Date(), lastResult: clip(result, 2000) })
      .where(eq(scheduledTasks.id, id))
      .catch(() => {});
    return { id: task.id, name: task.name, ok: false, result };
  }
}

/** Create a scheduled task (shared by the Settings UI, the API route and the
 * agent-facing create_schedule tool). Validates the cron expression. */
export async function createScheduledTask(input: {
  name: string;
  kind: "digest" | "monitor";
  cron?: string;
  prompt?: string;
}): Promise<{ id: number; name: string; kind: string; cron: string }> {
  const cron = input.cron?.trim() || "0 13 * * *";
  if (!parseCron(cron)) throw new Error(`Invalid cron expression: ${cron}`);
  const [row] = await db
    .insert(scheduledTasks)
    .values({ name: input.name, kind: input.kind, cron, prompt: input.prompt ?? "" })
    .returning({ id: scheduledTasks.id, name: scheduledTasks.name, kind: scheduledTasks.kind, cron: scheduledTasks.cron });
  return row;
}

/** Lazily seed the default Morning digest when the table is empty
 * (idempotent — one statement, so two concurrent cron calls can't both seed).
 * Deliberately raw SQL: an atomic insert-if-absent Drizzle can't express.
 * NOTE this bypasses schema types — if scheduled_tasks ever gains a NOT NULL
 * column without a SQL default, this statement breaks at runtime only. */
async function ensureSeedTask(): Promise<void> {
  await db.execute(sql`
    INSERT INTO scheduled_tasks (name, kind, cron, prompt)
    SELECT 'Morning digest', 'digest', '0 13 * * *', ''
    WHERE NOT EXISTS (SELECT 1 FROM scheduled_tasks)`);
}

/** Run every enabled task whose schedule has fired since its last run. */
export async function runDueTasks(): Promise<TaskResult[]> {
  await ensureSeedTask();
  const tasks = await db
    .select()
    .from(scheduledTasks)
    .where(eq(scheduledTasks.enabled, true))
    .orderBy(asc(scheduledTasks.id));
  const now = new Date();
  const results: TaskResult[] = [];
  for (const task of tasks) {
    const lowerBound = task.lastRunAt ?? task.createdAt;
    if (!isDue(task.cron, lowerBound, now)) continue;
    // Claim the slot atomically (compare-and-swap on lastRunAt) so two
    // overlapping cron invocations — per-minute external cron plus Vercel, or
    // a retried request — can never both run the same schedule slot.
    const claimed = await db
      .update(scheduledTasks)
      .set({ lastRunAt: now })
      .where(
        and(
          eq(scheduledTasks.id, task.id),
          task.lastRunAt
            ? eq(scheduledTasks.lastRunAt, task.lastRunAt)
            : isNull(scheduledTasks.lastRunAt),
        ),
      )
      .returning({ id: scheduledTasks.id });
    if (!claimed.length) continue; // another invocation claimed it
    try {
      results.push(await runTask(task.id));
    } catch (err) {
      results.push({
        id: task.id,
        name: task.name,
        ok: false,
        result: `Error: ${err instanceof Error ? err.message : String(err)}`,
      });
    }
  }
  return results;
}
