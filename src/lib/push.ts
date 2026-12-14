import { eq } from "drizzle-orm";
import webpush from "web-push";
import { db } from "@/db";
import { pushSubscriptions } from "@/db/schema";
import { getSettings, updateSettings } from "@/lib/settings";
import { assertPublicUrl } from "@/lib/safe-fetch";

/** Push endpoints become server-side egress (web-push POSTs a VAPID-signed
 * JWT to them on every notification), so they get the same public-host guard
 * as every other stored URL — plus an https requirement. Throws on bad input. */
export async function assertValidPushEndpoint(endpoint: string): Promise<URL> {
  const url = await assertPublicUrl(endpoint);
  if (url.protocol !== "https:") throw new Error("push endpoint must be https");
  return url;
}

export async function ensureVapidKeys(): Promise<{
  publicKey: string;
  privateKey: string;
}> {
  const settings = await getSettings();
  if (settings.vapidPublicKey && settings.vapidPrivateKey) {
    return { publicKey: settings.vapidPublicKey, privateKey: settings.vapidPrivateKey };
  }
  const keys = webpush.generateVAPIDKeys();
  await updateSettings({ vapidPublicKey: keys.publicKey, vapidPrivateKey: keys.privateKey });
  return keys;
}

function vapidOptions(publicKey: string, privateKey: string) {
  return {
    vapidDetails: { subject: "mailto:jarvis@localhost", publicKey, privateKey },
    // Socket timeout: one hung endpoint must not stall reminders/digests.
    timeout: 10_000,
  };
}

/** Send a notification to every stored subscription; prunes dead ones (410/404).
 * Returns the number of subscriptions that accepted the push. Per-subscription
 * errors are isolated so one bad endpoint never blocks the rest. */
export async function sendPushToAll(
  title: string,
  body: string,
  opts: { url?: string; excludeDeviceId?: number | null } = {},
): Promise<number> {
  const { publicKey, privateKey } = await ensureVapidKeys();
  const all = await db.select().from(pushSubscriptions);
  const subs = opts.excludeDeviceId ? all.filter((s) => s.deviceId !== opts.excludeDeviceId) : all;
  const options = vapidOptions(publicKey, privateKey);
  const payload = JSON.stringify({ title, body, ...(opts.url ? { url: opts.url } : {}) });

  const results = await Promise.allSettled(
    subs.map(async (sub) => {
      await webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        payload,
        options,
      );
    }),
  );

  let sent = 0;
  for (let i = 0; i < subs.length; i++) {
    const outcome = results[i];
    if (outcome.status === "fulfilled") {
      sent++;
      continue;
    }
    const reason: unknown = outcome.reason;
    let status: number | undefined;
    if (reason && typeof reason === "object" && "statusCode" in reason) {
      const code: unknown = reason.statusCode;
      if (typeof code === "number") status = code;
    }
    if (status === 404 || status === 410) {
      await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, subs[i].id)).catch(() => {});
    }
  }
  return sent;
}
