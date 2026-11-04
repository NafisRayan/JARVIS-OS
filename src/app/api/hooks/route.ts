import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { SESSION_COOKIE, isValidSession } from "@/lib/auth";
import {
  clearHookEvents,
  deleteHookEvent,
  ensureHookSecret,
  recentHookEvents,
} from "@/lib/hooks";

export async function GET() {
  await connection(); // request-time: avoid prerender DB access
  const sessionOk = await isValidSession((await cookies()).get(SESSION_COOKIE)?.value);
  if (!sessionOk) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const secret = await ensureHookSecret();
  const events = await recentHookEvents(20);
  return NextResponse.json({ secret, events });
}

export async function DELETE(request: Request) {
  await connection();
  const sessionOk = await isValidSession((await cookies()).get(SESSION_COOKIE)?.value);
  if (!sessionOk) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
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
