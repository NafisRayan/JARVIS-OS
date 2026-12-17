import { NextResponse, connection } from "next/server";
import { z } from "zod";
import { createMcpServer, deleteMcpServer, listMcpServers, McpInput, publicServer, updateMcpServer } from "@/lib/mcp";
import { idParam, requireSession, unauthorized, zodError, requireOwner, ownerOnly } from "@/lib/route-auth";

export async function GET() {
  await connection();
  if (!(await requireSession())) return unauthorized();
  return NextResponse.json({ servers: (await listMcpServers()).map(publicServer) });
}

export async function POST(request: Request) {
  if (!(await requireSession())) return unauthorized();
  if (!(await requireOwner())) return ownerOnly();
  const parsed = McpInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return zodError(parsed.error.issues);
  try {
    return NextResponse.json({ server: publicServer(await createMcpServer(parsed.data)) });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "invalid server" }, { status: 400 });
  }
}

const Patch = McpInput.partial().extend({ id: z.number().int() });

export async function PATCH(request: Request) {
  if (!(await requireSession())) return unauthorized();
  if (!(await requireOwner())) return ownerOnly();
  const parsed = Patch.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return zodError(parsed.error.issues);
  const { id, ...patch } = parsed.data;
  try {
    const row = await updateMcpServer(id, patch);
    return row ? NextResponse.json({ server: publicServer(row) }) : NextResponse.json({ error: "not found" }, { status: 404 });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "invalid server" }, { status: 400 });
  }
}

export async function DELETE(request: Request) {
  if (!(await requireSession())) return unauthorized();
  if (!(await requireOwner())) return ownerOnly();
  const id = idParam(new URL(request.url).searchParams.get("id"));
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });
  return (await deleteMcpServer(id)) ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "not found" }, { status: 404 });
}
