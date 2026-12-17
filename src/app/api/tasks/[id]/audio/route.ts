import { requireSession, unauthorized } from "@/lib/route-auth";
import { NextResponse } from "next/server";
import { connection } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { scheduledTasks } from "@/db/schema";

/** GET /api/tasks/[id]/audio — the task's latest briefing as audio/wav. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  await connection();
  if (!(await requireSession())) return unauthorized();
  const { id } = await params;
  const taskId = Number(id);
  if (!Number.isInteger(taskId) || taskId <= 0) {
    return NextResponse.json({ error: "invalid id" }, { status: 400 });
  }
  const rows = await db
    .select({ lastAudio: scheduledTasks.lastAudio, name: scheduledTasks.name })
    .from(scheduledTasks)
    .where(eq(scheduledTasks.id, taskId));
  const audio = rows[0]?.lastAudio;
  if (!audio) {
    return NextResponse.json({ error: "no audio for this task yet" }, { status: 404 });
  }
  return new Response(new Uint8Array(Buffer.from(audio, "base64")), {
    headers: {
      "Content-Type": "audio/wav",
      "Cache-Control": "no-store",
    },
  });
}
