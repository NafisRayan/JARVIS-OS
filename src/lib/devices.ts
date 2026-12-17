import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { asc, eq, lt } from "drizzle-orm";
import { db } from "@/db";
import { devices, pairCodes, pushSubscriptions } from "@/db/schema";

/* Device pairing (OGAM Personal Mesh pairing by code/QR, adapted): a signed-in
 * device mints a single-use 6-digit code (TTL 120 s); the new device redeems
 * it for its own revocable session token `d1.<deviceId>.<secret>`. Only the
 * SHA-256 of the token is stored, so revoking deletes the row and the cookie
 * stops working on the next request. */

export const PAIR_CODE_TTL_MS = 120_000;
export const DEVICE_COOKIE_PREFIX = "d1.";

const sha = (s: string) => createHash("sha256").update(s).digest("hex");

export async function createPairCode(now = Date.now()): Promise<{ code: string; expiresAt: Date }> {
  await db.delete(pairCodes).where(lt(pairCodes.expiresAt, new Date(now)));
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const expiresAt = new Date(now + PAIR_CODE_TTL_MS);
  await db.insert(pairCodes).values({ code, expiresAt }).onConflictDoUpdate({ target: pairCodes.code, set: { expiresAt } });
  return { code, expiresAt };
}

/* Brute-force guard: 10 attempts per key per minute (in-memory; single instance). */
const attempts = new Map<string, { n: number; reset: number }>();
export function allowPairAttempt(key: string, now = Date.now()): boolean {
  if (attempts.size > 5000) for (const [k, v] of attempts) if (v.reset < now) attempts.delete(k);
  const a = attempts.get(key);
  if (!a || a.reset < now) {
    attempts.set(key, { n: 1, reset: now + 60_000 });
    return true;
  }
  a.n++;
  return a.n <= 10;
}
let consecutivePairMisses = 0;
const MAX_PAIR_MISSES_BEFORE_BURN = 3;

export function _resetPairAttempts() {
  attempts.clear();
  consecutivePairMisses = 0;
}

export async function redeemPairCode(
  code: string,
  info: { name?: string; ua?: string },
  now = Date.now(),
): Promise<{ token: string; deviceId: number } | null> {
  if (!/^\d{6}$/.test(code)) return null;
  const deleted = await db.delete(pairCodes).where(eq(pairCodes.code, code)).returning();
  const row = deleted[0];
  if (!row || row.expiresAt.getTime() < now) {
    consecutivePairMisses++;
    // Burn live codes after 3 consecutive misses (3 / 1,000,000 odds) so
    // brute-force stays blocked without letting a single stray probe DoS a live QR.
    if (consecutivePairMisses >= MAX_PAIR_MISSES_BEFORE_BURN) {
      await db.delete(pairCodes);
      consecutivePairMisses = 0;
    }
    return null;
  }
  consecutivePairMisses = 0;
  const secret = randomBytes(24).toString("base64url");
  const [dev] = await db
    .insert(devices)
    .values({ name: (info.name || guessName(info.ua ?? "")).slice(0, 64), ua: (info.ua ?? "").slice(0, 400), sessionHash: sha(`pending:${secret}`) })
    .returning();
  const token = `${DEVICE_COOKIE_PREFIX}${dev.id}.${secret}`;
  await db.update(devices).set({ sessionHash: sha(token) }).where(eq(devices.id, dev.id));
  return { token, deviceId: dev.id };
}

export function guessName(ua: string): string {
  if (/android/i.test(ua)) return "Android phone";
  if (/iphone|ipad/i.test(ua)) return "iPhone";
  if (/windows/i.test(ua)) return "Windows PC";
  if (/mac os/i.test(ua)) return "Mac";
  if (/linux/i.test(ua)) return "Linux";
  return "Device";
}

export function parseDeviceToken(token: string | undefined): number | null {
  if (!token?.startsWith(DEVICE_COOKIE_PREFIX)) return null;
  const id = Number(token.split(".")[1]);
  return Number.isInteger(id) && id > 0 ? id : null;
}

const lastTouch = new Map<number, number>();

export async function validateDeviceToken(token: string | undefined): Promise<number | null> {
  const id = parseDeviceToken(token);
  if (!id || !token) return null;
  try {
    const [dev] = await db.select().from(devices).where(eq(devices.id, id));
    if (!dev) return null;
    const a = Buffer.from(dev.sessionHash, "hex");
    const b = Buffer.from(sha(token), "hex");
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
    const now = Date.now();
    if ((lastTouch.get(id) ?? 0) < now - 5 * 60_000) {
      lastTouch.set(id, now);
      void db.update(devices).set({ lastSeen: new Date(now) }).where(eq(devices.id, id)).catch(() => {});
    }
    return id;
  } catch {
    return null; // table missing → device sessions simply don't validate
  }
}

export async function listDevices() {
  try {
    return await db
      .select({ id: devices.id, name: devices.name, ua: devices.ua, createdAt: devices.createdAt, lastSeen: devices.lastSeen })
      .from(devices)
      .orderBy(asc(devices.id));
  } catch {
    return [];
  }
}

export async function renameDevice(id: number, name: string) {
  const n = name.trim().slice(0, 64);
  if (!n) return false;
  return (await db.update(devices).set({ name: n }).where(eq(devices.id, id)).returning()).length > 0;
}

export async function revokeDevice(id: number) {
  // A revoked device must stop receiving pushes (they can carry inbox text).
  await db.delete(pushSubscriptions).where(eq(pushSubscriptions.deviceId, id)).catch(() => {});
  return (await db.delete(devices).where(eq(devices.id, id)).returning()).length > 0;
}
