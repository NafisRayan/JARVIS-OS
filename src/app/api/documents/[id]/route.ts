import { NextResponse, connection } from "next/server";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { documentChunks, documents } from "@/db/schema";
import { idParam, requireSession, unauthorized } from "@/lib/route-auth";

const PREVIEW_CHARS = 20_000;

/** Document preview: name + first 20 KB of its indexed text. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  await connection();
  if (!(await requireSession())) return unauthorized();
  const id = idParam((await ctx.params).id);
  if (!id) return NextResponse.json({ error: "bad id" }, { status: 400 });
  const [doc] = await db.select().from(documents).where(eq(documents.id, id));
  if (!doc) return NextResponse.json({ error: "not found" }, { status: 404 });
  const chunks = await db
    .select({ content: documentChunks.content })
    .from(documentChunks)
    .where(eq(documentChunks.documentId, id))
    .orderBy(asc(documentChunks.id));
  const text = chunks.map((c) => c.content).join("\n").slice(0, PREVIEW_CHARS);
  return NextResponse.json({ id: doc.id, name: doc.name, mime: doc.mime, projectId: doc.projectId, text });
}

/** Move a document between projects / global knowledge. */
export async function PATCH(request: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await requireSession())) return unauthorized();
  const id = idParam((await ctx.params).id);
  const body = (await request.json().catch(() => null)) as { projectId?: number | null } | null;
  if (!id || !body || !("projectId" in body)) return NextResponse.json({ error: "projectId required" }, { status: 400 });
  const projectId = body.projectId === null ? null : Number(body.projectId) || null;
  const rows = await db.update(documents).set({ projectId }).where(eq(documents.id, id)).returning();
  return rows.length ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "not found" }, { status: 404 });
}
