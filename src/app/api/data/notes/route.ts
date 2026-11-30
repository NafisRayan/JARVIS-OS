import { NextResponse } from "next/server";
import { connection } from "next/server";
import { cookies } from "next/headers";
import { SESSION_COOKIE, isValidSession } from "@/lib/auth";
import { addNote, deleteNote, listNotes } from "@/lib/data";

async function requireSession(): Promise<boolean> {
  return isValidSession((await cookies()).get(SESSION_COOKIE)?.value);
}

export async function GET() {
  await connection();
  if (!(await requireSession())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  return NextResponse.json({ notes: await listNotes() });
}

export async function POST(request: Request) {
  if (!(await requireSession())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const body = (await request.json().catch(() => null)) as {
    title?: unknown;
    body?: unknown;
  } | null;
  const title = typeof body?.title === "string" ? body.title.trim() : "";
  if (!title) {
    return NextResponse.json({ error: "title is required" }, { status: 400 });
  }
  const noteBody = typeof body?.body === "string" ? body.body : "";
  return NextResponse.json({ note: await addNote(title, noteBody) }, { status: 201 });
}

export async function DELETE(request: Request) {
  if (!(await requireSession())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const id = Number(new URL(request.url).searchParams.get("id"));
  if (!Number.isFinite(id)) {
    return NextResponse.json({ error: "valid id is required" }, { status: 400 });
  }
  const ok = await deleteNote(id);
  return ok ? NextResponse.json({ deleted: id }) : NextResponse.json({ error: "not found" }, { status: 404 });
}
