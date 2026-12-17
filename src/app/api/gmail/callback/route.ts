import { requireSession, unauthorized, requireOwner, ownerOnly } from "@/lib/route-auth";
import { NextResponse } from "next/server";
import { OAUTH_STATE_COOKIE, exchangeCodeForTokens } from "@/lib/tools/gmail";
import { safeEqual } from "@/lib/auth";

function errorRedirect(origin: string) {
  // Clear the one-time state cookie so a stale flow can't be replayed.
  const res = NextResponse.redirect(new URL("/basic/settings?gmail=error", origin));
  res.cookies.delete(OAUTH_STATE_COOKIE);
  return res;
}

export async function GET(request: Request) {
  if (!(await requireSession())) return unauthorized();
  if (!(await requireOwner())) return ownerOnly();
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  if (!code) {
    return errorRedirect(url.origin);
  }
  // OAuth CSRF guard: Google echoes the state we generated; it must match the
  // HttpOnly cookie from /api/gmail/auth (present only for flows the user
  // actually started in this browser).
  const state = url.searchParams.get("state");
  const cookieState = request.headers
    .get("cookie")
    ?.split(";")
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${OAUTH_STATE_COOKIE}=`))
    ?.slice(OAUTH_STATE_COOKIE.length + 1);
  if (!(await safeEqual(state, cookieState ?? ""))) {
    return errorRedirect(url.origin);
  }
  try {
    await exchangeCodeForTokens(code);
    // Connected: redirect and clear the one-time state cookie.
    const res = NextResponse.redirect(new URL("/basic/settings?gmail=connected", url.origin));
    res.cookies.delete(OAUTH_STATE_COOKIE);
    return res;
  } catch {
    return errorRedirect(url.origin);
  }
}
