import { requireSession, unauthorized } from "@/lib/route-auth";
import { NextResponse } from "next/server";
import { connection } from "next/server";
import { asc } from "drizzle-orm";
import { db } from "@/db";
import { scheduledTasks } from "@/db/schema";
import { parseCron } from "@/lib/scheduler";

// Request-time guard: never prerender this listing (cacheComponents).
export async function GET() {
  await connection();
  if (!(await requireSession())) return unauthorized();
  const tasks = await db.select().from(scheduledTasks).orderBy(asc(scheduledTasks.id));
  // Don't ship potentially large base64 audio blobs in the listing.
  return NextResponse.json({
    tasks: tasks.map(({ lastAudio, ...t }) => ({ ...t, hasAudio: !!lastAudio })),
  });
}

export async function POST(request: Request) {
  if (!(await requireSession())) return unauthorized();
  const body = (await request.json().catch(() => null)) as {
    name?: unknown;
    kind?: unknown;
    cron?: unknown;
    prompt?: unknown;
  } | null;
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  if (!name) {
    return NextResponse.json({ error: "name is required" }, { status: 400 });
  }
  const kind = body?.kind === "monitor" ? "monitor" : "digest";
  const cron = typeof body?.cron === "string" && body.cron.trim() ? body.cron.trim() : "0 13 * * *";
  if (!parseCron(cron)) {
    return NextResponse.json({ error: `invalid cron expression: ${cron}` }, { status: 400 });
  }
  const prompt = typeof body?.prompt === "string" ? body.prompt : "";
  const [task] = await db.insert(scheduledTasks).values({ name, kind, cron, prompt }).returning();
  return NextResponse.json({ task }, { status: 201 });
}
