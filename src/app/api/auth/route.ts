import { NextResponse } from "next/server";
import { expectedSessionToken, passphrase, safeEqual, SESSION_COOKIE } from "@/lib/auth";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    passphrase?: string;
  } | null;
  if (typeof body?.passphrase !== "string" || !(await safeEqual(body.passphrase, passphrase()))) {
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
