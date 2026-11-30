import { NextResponse } from "next/server";
import { connection } from "next/server";
import { cookies } from "next/headers";
import { SESSION_COOKIE, isValidSession } from "@/lib/auth";
import { addReminder, deleteReminder, listReminders } from "@/lib/reminders";

async function requireSession(): Promise<boolean> {
  return isValidSession((await cookies()).get(SESSION_COOKIE)?.value);
}

export async function GET() {
  await connection();
  if (!(await requireSession())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  return NextResponse.json({ reminders: await listReminders() });
}

export async function POST(request: Request) {
  if (!(await requireSession())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const body = (await request.json().catch(() => null)) as {
    text?: unknown;
    dueAt?: unknown;
  } | null;
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  const dueAt = typeof body?.dueAt === "string" ? body.dueAt : "";
  if (!text || !dueAt || Number.isNaN(new Date(dueAt).getTime())) {
    return NextResponse.json({ error: "text and valid dueAt are required" }, { status: 400 });
  }
  return NextResponse.json({ reminder: await addReminder(text, new Date(dueAt)) }, { status: 201 });
}

export async function DELETE(request: Request) {
  if (!(await requireSession())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const id = Number(new URL(request.url).searchParams.get("id"));
  if (!Number.isFinite(id)) {
    return NextResponse.json({ error: "valid id is required" }, { status: 400 });
  }
  const ok = await deleteReminder(id);
  return ok ? NextResponse.json({ deleted: id }) : NextResponse.json({ error: "not found" }, { status: 404 });
}
