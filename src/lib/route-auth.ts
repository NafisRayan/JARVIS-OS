import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { SESSION_COOKIE, isValidSession } from "@/lib/auth";

/* Shared guard for routes (defence in depth behind src/proxy.ts). Accepts the
 * owner session and paired-device sessions. */
export async function requireSession(): Promise<boolean> {
  return isValidSession((await cookies()).get(SESSION_COOKIE)?.value);
}

/** Owner session only (not a paired device): pairing more devices, managing
 * devices and registering passkeys must not be reachable from a device that
 * may have been stolen. */
export async function requireOwner(): Promise<boolean> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return Boolean(token && !token.startsWith("d1.") && (await isValidSession(token)));
}

export function ownerOnly() {
  return NextResponse.json({ error: "Only the main device can do this." }, { status: 403 });
}

export function unauthorized() {
  return NextResponse.json({ error: "unauthorized" }, { status: 401 });
}

export function badRequest(error: string, extra: Record<string, unknown> = {}) {
  return NextResponse.json({ error, ...extra }, { status: 400 });
}

export function zodError(issues: Array<{ path: PropertyKey[]; message: string }>) {
  const msg = issues.map((i) => `${i.path.map(String).join(".") || "body"}: ${i.message}`).join("; ");
  return NextResponse.json({ error: msg || "invalid body", issues }, { status: 400 });
}

export function idParam(v: string | null | undefined): number | null {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
}
