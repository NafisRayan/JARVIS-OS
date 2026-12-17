import { requireSession, unauthorized, requireOwner, ownerOnly } from "@/lib/route-auth";
import { NextResponse } from "next/server";
import { OAUTH_STATE_COOKIE, gmailAuthUrl, isConnected } from "@/lib/tools/gmail";

export async function GET() {
  if (!(await requireSession())) return unauthorized();
  if (!(await requireOwner())) return ownerOnly();
  try {
    const connected = await isConnected();
    if (!process.env.GOOGLE_CLIENT_ID) {
      return NextResponse.json(
        { error: "Gmail not configured: set GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET (see README)" },
        { status: 400 },
      );
    }
    // Random state, verified by the callback against this HttpOnly cookie so a
    // cross-site callback navigation can't link a foreign Google account.
    const state = crypto.randomUUID();
    const res = NextResponse.json({ connected, authUrl: gmailAuthUrl(state) });
    res.cookies.set(OAUTH_STATE_COOKIE, state, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/api/gmail",
      maxAge: 600,
    });
    return res;
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gmail auth error" },
      { status: 500 },
    );
  }
}
