import { NextResponse } from "next/server";
import { expectedSessionToken, passphrase, safeEqual, SESSION_COOKIE } from "@/lib/auth";
import { lockedFor, recordFailure, recordSuccess } from "@/lib/auth-guard";

/** Delay every failed attempt so an internet-reachable deployment can't be
 * brute-forced at request speed (the well-known default passphrase is a
 * documented tradeoff; this just makes guessing slow). */
const FAILED_LOGIN_DELAY_MS = 750;

function locked(retryAfter: number) {
  return NextResponse.json(
    { error: `Too many attempts. Try again in ${retryAfter}s.`, retryAfter },
    { status: 429, headers: { "Retry-After": String(retryAfter) } },
  );
}

export async function POST(request: Request) {
  const wait = await lockedFor();
  if (wait > 0) return locked(wait);
  const body = (await request.json().catch(() => null)) as {
    passphrase?: string;
  } | null;
  if (typeof body?.passphrase !== "string" || !(await safeEqual(body.passphrase, passphrase()))) {
    const lockedNow = await recordFailure();
    const { promise, resolve } = Promise.withResolvers<void>();
    setTimeout(resolve, FAILED_LOGIN_DELAY_MS);
    await promise;
    if (lockedNow > 0) return locked(lockedNow);
    return NextResponse.json({ error: "wrong passphrase" }, { status: 401 });
  }
  await recordSuccess();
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
