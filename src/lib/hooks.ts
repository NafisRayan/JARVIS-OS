import { randomBytes } from "crypto";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { hookEvents } from "@/db/schema";
import { getSettings, updateSettings } from "@/lib/settings";

/** Return the webhook secret, generating and persisting one if missing. */
export async function ensureHookSecret(): Promise<string> {
  const settings = await getSettings();
  if (settings.hookSecret) return settings.hookSecret;
  const hookSecret = randomBytes(16).toString("hex");
  await updateSettings({ hookSecret });
  return hookSecret;
}

export async function recentHookEvents(limit = 10) {
  return db.select().from(hookEvents).orderBy(desc(hookEvents.id)).limit(limit);
}

export async function recordHookEvent(source: string, payload: unknown) {
  const [row] = await db
    .insert(hookEvents)
    .values({ source, payload: payload as Record<string, unknown> })
    .returning();
  // Webhook-triggered automation rules are dispatched by the hooks ROUTE via
  // Next's post-response `after()` — not here: a bare fire-and-forget dies
  // when a serverless function freezes after its response. The route owns
  // the trigger so one run covers a whole multi-event payload.
  return row;
}

export async function deleteHookEvent(id: number) {
  await db.delete(hookEvents).where(eq(hookEvents.id, id));
}

export async function clearHookEvents() {
  await db.delete(hookEvents);
}
