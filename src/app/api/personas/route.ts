import { NextResponse, connection } from "next/server";
import { z } from "zod";
import { createPersona, deletePersona, listPersonas, PersonaInput, updatePersona } from "@/lib/projects";
import { idParam, requireSession, unauthorized, zodError } from "@/lib/route-auth";

export async function GET() {
  await connection();
  if (!(await requireSession())) return unauthorized();
  return NextResponse.json({ personas: await listPersonas() });
}

export async function POST(request: Request) {
  if (!(await requireSession())) return unauthorized();
  const parsed = PersonaInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return zodError(parsed.error.issues);
  return NextResponse.json({ persona: await createPersona(parsed.data) });
}

const Patch = PersonaInput.partial().extend({ id: z.number().int() });

export async function PATCH(request: Request) {
  if (!(await requireSession())) return unauthorized();
  const parsed = Patch.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return zodError(parsed.error.issues);
  const { id, ...patch } = parsed.data;
  const persona = await updatePersona(id, patch);
  return persona ? NextResponse.json({ persona }) : NextResponse.json({ error: "not found" }, { status: 404 });
}

export async function DELETE(request: Request) {
  if (!(await requireSession())) return unauthorized();
  const id = idParam(new URL(request.url).searchParams.get("id"));
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });
  return (await deletePersona(id)) ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "not found" }, { status: 404 });
}
