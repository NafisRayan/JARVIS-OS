import { NextResponse } from "next/server";
import { connection } from "next/server";
import { cookies } from "next/headers";
import { SESSION_COOKIE, isValidSession } from "@/lib/auth";
import { addTodo, completeTodo, deleteTodo, listTodos } from "@/lib/data";

async function requireSession(): Promise<boolean> {
  return isValidSession((await cookies()).get(SESSION_COOKIE)?.value);
}

export async function GET() {
  await connection();
  if (!(await requireSession())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  return NextResponse.json({ todos: await listTodos() });
}

export async function POST(request: Request) {
  if (!(await requireSession())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const body = (await request.json().catch(() => null)) as { text?: unknown } | null;
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  if (!text) {
    return NextResponse.json({ error: "text is required" }, { status: 400 });
  }
  return NextResponse.json({ todo: await addTodo(text) }, { status: 201 });
}

export async function PATCH(request: Request) {
  if (!(await requireSession())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const body = (await request.json().catch(() => null)) as { id?: unknown; done?: unknown } | null;
  const id = Number(body?.id);
  if (!Number.isFinite(id) || typeof body?.done !== "boolean") {
    return NextResponse.json({ error: "id and boolean done are required" }, { status: 400 });
  }
  const todo = await completeTodo(id, body.done);
  if (!todo) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({ todo });
}

export async function DELETE(request: Request) {
  if (!(await requireSession())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const id = Number(new URL(request.url).searchParams.get("id"));
  if (!Number.isFinite(id)) {
    return NextResponse.json({ error: "valid id is required" }, { status: 400 });
  }
  const ok = await deleteTodo(id);
  return ok ? NextResponse.json({ deleted: id }) : NextResponse.json({ error: "not found" }, { status: 404 });
}
