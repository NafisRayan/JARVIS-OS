import { NextResponse, connection } from "next/server";
import { deleteInboxItem, getInboxBlob, markConsumed } from "@/lib/inbox";
import { idParam, requireSession, unauthorized } from "@/lib/route-auth";

type Ctx = { params: Promise<{ id: string }> };

/** Download a blob item (or the text as text/plain). */
export async function GET(_req: Request, ctx: Ctx) {
  await connection();
  if (!(await requireSession())) return unauthorized();
  const id = idParam((await ctx.params).id);
  const row = id ? await getInboxBlob(id) : null;
  if (!row) return NextResponse.json({ error: "not found" }, { status: 404 });
  await markConsumed(row.id);
  if (row.blob) {
    return new Response(new Uint8Array(row.blob), {
      headers: {
        "Content-Type": row.mime || "application/octet-stream",
        "Content-Disposition": `attachment; filename="${(row.name || "file").replace(/[^\w.\- ]/g, "_")}"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  }
  return new Response(row.content, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}

export async function DELETE(_req: Request, ctx: Ctx) {
  if (!(await requireSession())) return unauthorized();
  const id = idParam((await ctx.params).id);
  return id && (await deleteInboxItem(id)) ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "not found" }, { status: 404 });
}
