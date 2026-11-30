import { NextResponse } from "next/server";
import { connection } from "next/server";
import { cookies } from "next/headers";
import { SESSION_COOKIE, isValidSession } from "@/lib/auth";
import { addRule, deleteRule, listRules, runRule, updateRule } from "@/lib/automations";

async function requireSession(): Promise<boolean> {
  return isValidSession((await cookies()).get(SESSION_COOKIE)?.value);
}

export async function GET() {
  await connection();
  if (!(await requireSession())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  return NextResponse.json({ rules: await listRules() });
}

export async function POST(request: Request) {
  if (!(await requireSession())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  // Run-now support: POST { id, action: "run" }
  const body = (await request.json().catch(() => null)) as {
    id?: unknown;
    action?: unknown;
    name?: unknown;
    whenText?: unknown;
    thenText?: unknown;
  } | null;
  if (body?.action === "run" && typeof body.id === "number") {
    const result = await runRule(body.id);
    return NextResponse.json({ ...result, id: body.id });
  }
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  const whenText = typeof body?.whenText === "string" ? body.whenText.trim() : "";
  const thenText = typeof body?.thenText === "string" ? body.thenText.trim() : "";
  if (!name || !whenText || !thenText) {
    return NextResponse.json({ error: "name, whenText and thenText are required" }, { status: 400 });
  }
  return NextResponse.json({ rule: await addRule(name, whenText, thenText) }, { status: 201 });
}

export async function PATCH(request: Request) {
  if (!(await requireSession())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const body = (await request.json().catch(() => null)) as {
    id?: unknown;
    name?: unknown;
    whenText?: unknown;
    thenText?: unknown;
    enabled?: unknown;
  } | null;
  const id = Number(body?.id);
  if (!Number.isFinite(id)) {
    return NextResponse.json({ error: "valid id is required" }, { status: 400 });
  }
  const patch: { name?: string; whenText?: string; thenText?: string; enabled?: boolean } = {};
  if (typeof body?.name === "string") patch.name = body.name;
  if (typeof body?.whenText === "string") patch.whenText = body.whenText;
  if (typeof body?.thenText === "string") patch.thenText = body.thenText;
  if (typeof body?.enabled === "boolean") patch.enabled = body.enabled;
  const rule = await updateRule(id, patch);
  if (!rule) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({ rule });
}

export async function DELETE(request: Request) {
  if (!(await requireSession())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const id = Number(new URL(request.url).searchParams.get("id"));
  if (!Number.isFinite(id)) {
    return NextResponse.json({ error: "valid id is required" }, { status: 400 });
  }
  const ok = await deleteRule(id);
  return ok ? NextResponse.json({ deleted: id }) : NextResponse.json({ error: "not found" }, { status: 404 });
}
