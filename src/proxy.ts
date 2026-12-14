import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { SESSION_COOKIE, isValidSession } from "@/lib/auth";
import { DEVICE_COOKIE_PREFIX, validateDeviceToken } from "@/lib/devices";

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  if (await isValidSession(token)) return NextResponse.next();
  // Paired devices carry their own revocable token (devices.ts).
  if (token?.startsWith(DEVICE_COOKIE_PREFIX) && (await validateDeviceToken(token))) return NextResponse.next();
  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const loginUrl = new URL("/login", request.url);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  // /api/cron authenticates itself (session cookie OR x-jarvis-key) because
  // external cron services have no session cookie.
  // /api/hooks authenticates itself (x-hook-secret) for the same reason.
  // /api/telegram authenticates itself (x-telegram-bot-api-secret-token) —
  // Telegram's servers can't hold a session cookie either.
  // /pair/<code> and /api/pair/redeem let a new device redeem a pairing code
  // before it has a session (codes are single-use, 120 s, rate limited).
  // Public PWA files (manifest, service worker, offline page, icon) must load
  // logged out, or install + SW registration on /login break.
  matcher: [
    "/((?!login|_next/static|_next/image|favicon.ico|manifest.json|sw.js|offline.html|icon.svg|whisper-worker.js|api/auth|api/cron|api/hooks|api/telegram|pair|api/pair/redeem).*)",
  ],
};
