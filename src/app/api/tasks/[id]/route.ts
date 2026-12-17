import { requireSession, unauthorized } from "@/lib/route-auth";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { scheduledTasks } from "@/db/schema";
import { parseCron, runTask } from "@/lib/scheduler";

type Params = { params: Promise<{ id: string }> };

async function taskId({ params }: Params): Promise<number | null> {
  const { id } = await params;
  const n = Number(id);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function notFound() {
  return NextResponse.json({ error: "task not found" }, { status: 404 });
}

/** PATCH { enabled?, cron?, prompt?, name? } — partial update. */
export async function PATCH(request: Request, params: Params) {
  if (!(await requireSession())) return unauthorized();
  const id = await taskId(params);
  if (id === null) return NextResponse.json({ error: "invalid id" }, { status: 400 });
  const body = (await request.json().catch(() => null)) as {
    enabled?: unknown;
    cron?: unknown;
    prompt?: unknown;
    name?: unknown;
  } | null;
  if (!body) return NextResponse.json({ error: "invalid body" }, { status: 400 });

  const values: Partial<typeof scheduledTasks.$inferInsert> = {};
  if (typeof body.enabled === "boolean") values.enabled = body.enabled;
  if (typeof body.name === "string" && body.name.trim()) values.name = body.name.trim();
  if (typeof body.prompt === "string") values.prompt = body.prompt;
  if (typeof body.cron === "string" && body.cron.trim()) {
    const cron = body.cron.trim();
    if (!parseCron(cron)) {
      return NextResponse.json({ error: `invalid cron expression: ${cron}` }, { status: 400 });
    }
    values.cron = cron;
  }
  if (Object.keys(values).length === 0) {
    return NextResponse.json({ error: "nothing to update" }, { status: 400 });
  }
  const [task] = await db.update(scheduledTasks).set(values).where(eq(scheduledTasks.id, id)).returning();
  if (!task) return notFound();
  return NextResponse.json({ task });
}

export async function DELETE(request: Request, params: Params) {
  if (!(await requireSession())) return unauthorized();
  const id = await taskId(params);
  if (id === null) return NextResponse.json({ error: "invalid id" }, { status: 400 });
  const [task] = await db.delete(scheduledTasks).where(eq(scheduledTasks.id, id)).returning();
  if (!task) return notFound();
  return NextResponse.json({ ok: true });
}

/** POST = run now (same path as a scheduled fire). */
export async function POST(request: Request, params: Params) {
  if (!(await requireSession())) return unauthorized();
  const id = await taskId(params);
  if (id === null) return NextResponse.json({ error: "invalid id" }, { status: 400 });
  const result = await runTask(id);
  if (result.result === "Task not found.") return notFound();
  const [task] = await db.select().from(scheduledTasks).where(eq(scheduledTasks.id, id));
  return NextResponse.json({ ...result, task });
}
