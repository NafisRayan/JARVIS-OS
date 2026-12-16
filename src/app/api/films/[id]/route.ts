import { NextResponse, connection } from "next/server";
import { getFilm } from "@/lib/film";
import { idParam, requireSession, unauthorized } from "@/lib/route-auth";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  await connection();
  if (!(await requireSession())) return unauthorized();
  const id = idParam((await ctx.params).id);
  if (!id) return NextResponse.json({ error: "bad id" }, { status: 400 });
  const film = await getFilm(id);
  return film ? NextResponse.json({ film }) : NextResponse.json({ error: "not found" }, { status: 404 });
}
