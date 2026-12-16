import { and, eq, gte, sql } from "drizzle-orm";
import { db } from "@/db";
import { authState } from "@/db/schema";

/* Login lockout: 5 failures → 60 s lock, doubling per further lock up to 1 h.
 * Stored in the DB so a restart doesn't reset it. Degrades to "no lockout"
 * when the table is missing (pre-push). */

export const MAX_FAILURES = 5;
export const BASE_LOCK_MS = 60_000;
export const MAX_LOCK_MS = 60 * 60_000;

export function lockDuration(lockCount: number): number {
  return Math.min(MAX_LOCK_MS, BASE_LOCK_MS * 2 ** Math.max(0, lockCount - 1));
}

async function row() {
  const r = (await db.select().from(authState).where(eq(authState.id, 1)))[0];
  if (r) return r;
  return (await db.insert(authState).values({ id: 1 }).onConflictDoNothing().returning())[0] ?? { id: 1, failures: 0, lockedUntil: null, lockCount: 0 };
}

/** Seconds until unlock, or 0 when login is allowed. */
export async function lockedFor(now = Date.now()): Promise<number> {
  try {
    const r = await row();
    const until = r.lockedUntil?.getTime() ?? 0;
    return until > now ? Math.ceil((until - now) / 1000) : 0;
  } catch {
    return 0;
  }
}

export async function recordFailure(now = Date.now()): Promise<number> {
  try {
    await row(); // ensure the row exists
    // Atomic increment: parallel wrong guesses can't all read 0 and write 1.
    const [r] = await db
      .update(authState)
      .set({ failures: sql`${authState.failures} + 1` })
      .where(eq(authState.id, 1))
      .returning();
    if (r && r.failures >= MAX_FAILURES) {
      const [locked] = await db
        .update(authState)
        .set({ failures: 0, lockCount: sql`${authState.lockCount} + 1` })
        .where(and(eq(authState.id, 1), gte(authState.failures, MAX_FAILURES)))
        .returning();
      if (!locked) return 0; // another request already applied this lock
      const ms = lockDuration(locked.lockCount);
      await db.update(authState).set({ lockedUntil: new Date(now + ms) }).where(eq(authState.id, 1));
      return Math.ceil(ms / 1000);
    }
    return 0;
  } catch {
    return 0;
  }
}

export async function recordSuccess() {
  try {
    await db.update(authState).set({ failures: 0, lockCount: 0, lockedUntil: null }).where(eq(authState.id, 1));
  } catch {
    /* table missing */
  }
}
