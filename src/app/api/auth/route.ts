import { NextResponse } from "next/server";
import { expectedSessionToken, SESSION_COOKIE } from "@/lib/auth";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    passphrase?: string;
  } | null;
  const expected = process.env.JARVIS_PASSPHRASE || "jarvis";
  if (!body?.passphrase || body.passphrase !== expected) {
    return NextResponse.json({ error: "wrong passphrase" }, { status: 401 });
  }
  const token = await expectedSessionToken();
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 30,
    path: "/",
  });
  return res;
}
