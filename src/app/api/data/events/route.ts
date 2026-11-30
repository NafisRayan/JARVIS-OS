import { NextResponse } from "next/server";
import { connection } from "next/server";
import { cookies } from "next/headers";
import { SESSION_COOKIE, isValidSession } from "@/lib/auth";
import { addEvent, deleteEvent, listEvents } from "@/lib/data";

async function requireSession(): Promise<boolean> {
  return isValidSession((await cookies()).get(SESSION_COOKIE)?.value);
}

export async function GET() {
  await connection();
  if (!(await requireSession())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  return NextResponse.json({ events: await listEvents() });
}

export async function POST(request: Request) {
  if (!(await requireSession())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const body = (await request.json().catch(() => null)) as {
    title?: unknown;
    startAt?: unknown;
    notes?: unknown;
  } | null;
  const title = typeof body?.title === "string" ? body.title.trim() : "";
  const startAt = typeof body?.startAt === "string" ? body.startAt : "";
  if (!title || !startAt || Number.isNaN(new Date(startAt).getTime())) {
    return NextResponse.json({ error: "title and valid startAt are required" }, { status: 400 });
  }
  const notes = typeof body?.notes === "string" ? body.notes : "";
  return NextResponse.json({ event: await addEvent(title, startAt, notes) }, { status: 201 });
}

export async function DELETE(request: Request) {
  if (!(await requireSession())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const id = Number(new URL(request.url).searchParams.get("id"));
  if (!Number.isFinite(id)) {
    return NextResponse.json({ error: "valid id is required" }, { status: 400 });
  }
  const ok = await deleteEvent(id);
  return ok ? NextResponse.json({ deleted: id }) : NextResponse.json({ error: "not found" }, { status: 404 });
}
