import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { connection } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { pushSubscriptions } from "@/db/schema";
import { SESSION_COOKIE, isValidSession } from "@/lib/auth";
import { assertValidPushEndpoint, ensureVapidKeys } from "@/lib/push";
import { parseDeviceToken } from "@/lib/devices";

async function requireSession(): Promise<Response | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!(await isValidSession(token))) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  return null;
}

/** Return the VAPID public key, generating and persisting keys on first use. */
export async function GET() {
  const denied = await requireSession();
  if (denied) return denied;
  await connection();
  const { publicKey } = await ensureVapidKeys();
  return NextResponse.json({ publicKey });
}

/** Subscribe: upsert by endpoint. */
export async function POST(request: Request) {
  const denied = await requireSession();
  if (denied) return denied;
  const body = (await request.json().catch(() => null)) as {
    endpoint?: unknown;
    keys?: { p256dh?: unknown; auth?: unknown };
  } | null;
  const endpoint = typeof body?.endpoint === "string" ? body.endpoint : "";
  const p256dh = typeof body?.keys?.p256dh === "string" ? body.keys.p256dh : "";
  const auth = typeof body?.keys?.auth === "string" ? body.keys.auth : "";
  if (!endpoint || !p256dh || !auth) {
    return NextResponse.json({ error: "endpoint and keys.p256dh/keys.auth are required" }, { status: 400 });
  }
  // The endpoint is dialed server-side on every notification — public https
  // only, or this route becomes an SSRF vector into internal hosts.
  try {
    await assertValidPushEndpoint(endpoint);
  } catch (err) {
    return NextResponse.json(
      { error: `rejected endpoint: ${err instanceof Error ? err.message : "invalid URL"}` },
      { status: 400 },
    );
  }
  // Bind the subscription to the paired device (revoking it deletes these).
  const deviceId = parseDeviceToken((await cookies()).get(SESSION_COOKIE)?.value);
  await db
    .insert(pushSubscriptions)
    .values({ endpoint, p256dh, auth, deviceId })
    .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: { p256dh, auth, deviceId } });
  return NextResponse.json({ ok: true });
}

/** Unsubscribe by endpoint (?endpoint=...). */
export async function DELETE(request: Request) {
  const denied = await requireSession();
  if (denied) return denied;
  const endpoint = new URL(request.url).searchParams.get("endpoint");
  if (!endpoint) {
    return NextResponse.json({ error: "endpoint is required" }, { status: 400 });
  }
  await db.delete(pushSubscriptions).where(eq(pushSubscriptions.endpoint, endpoint));
  return NextResponse.json({ ok: true });
}
