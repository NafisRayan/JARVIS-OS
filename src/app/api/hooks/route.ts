import { NextResponse } from "next/server";
import { connection } from "next/server";
import { ownerOnly, requireOwner, requireSession, unauthorized } from "@/lib/route-auth";
import {
  clearHookEvents,
  deleteHookEvent,
  ensureHookSecret,
  recentHookEvents,
} from "@/lib/hooks";

export async function GET() {
  await connection(); // request-time: avoid prerender DB access
  if (!(await requireSession())) return unauthorized();
  if (!(await requireOwner())) return ownerOnly();
  const secret = await ensureHookSecret();
  const events = await recentHookEvents(20);
  return NextResponse.json({ secret, events });
}

export async function DELETE(request: Request) {
  await connection();
  if (!(await requireSession())) return unauthorized();
  if (!(await requireOwner())) return ownerOnly();
  const url = new URL(request.url);
  if (url.searchParams.get("all") === "1") {
    await clearHookEvents();
    return NextResponse.json({ cleared: true });
  }
  const id = Number(url.searchParams.get("id"));
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "provide ?id=<number> or ?all=1" }, { status: 400 });
  }
  await deleteHookEvent(id);
  return NextResponse.json({ deleted: id });
}
