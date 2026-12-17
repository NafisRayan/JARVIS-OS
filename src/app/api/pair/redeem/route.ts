import { NextResponse } from "next/server";
import { SESSION_COOKIE } from "@/lib/auth";
import { allowPairAttempt, redeemPairCode } from "@/lib/devices";

/** Public (proxy-excluded): a new device trades a single-use code for its
 * own revocable session cookie. Rate limited per client IP. */
export async function POST(request: Request) {
  const ip = request.headers.get("x-real-ip")?.trim() || request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (!allowPairAttempt(ip)) {
    return NextResponse.json({ error: "Too many attempts. Wait a minute." }, { status: 429 });
  }
  const body = (await request.json().catch(() => null)) as { code?: unknown; name?: unknown } | null;
  const code = typeof body?.code === "string" ? body.code.trim() : "";
  const result = await redeemPairCode(code, {
    name: typeof body?.name === "string" ? body.name : undefined,
    ua: request.headers.get("user-agent") ?? "",
  });
  if (!result) return NextResponse.json({ error: "Code invalid or expired." }, { status: 400 });
  const res = NextResponse.json({ ok: true, deviceId: result.deviceId });
  res.cookies.set(SESSION_COOKIE, result.token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 365,
    path: "/",
  });
  return res;
}
