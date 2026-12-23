import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { SESSION_COOKIE, isValidSession, safeEqual } from "@/lib/auth";
import { runDueTasks } from "@/lib/scheduler";
import { runDueReminders } from "@/lib/reminders";
import { runEnabledRules } from "@/lib/automations";

export const maxDuration = 60;

async function handle(request: Request) {
  await connection(); // request-time: external cron must never hit a prerender
  // Auth lives in this route (not src/proxy.ts) so external cron services can
  // reach it with a header instead of a session cookie.
  // Vercel Cron sends `Authorization: Bearer $CRON_SECRET`; other schedulers
  // may send the same secret in `x-jarvis-key`. The login passphrase is NOT
  // accepted here: it would bypass the login lockout and allow brute force.
  const cronSecret = process.env.CRON_SECRET?.trim() ?? "";
  const bearer = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  const keyOk =
    !!cronSecret &&
    ((await safeEqual(bearer, cronSecret)) || (await safeEqual(request.headers.get("x-jarvis-key"), cronSecret)));
  // Cookie auth is POST-only: a cross-site GET navigation carries SameSite=Lax
  // cookies and must not be able to trigger state-changing runs.
  const sessionOk =
    request.method === "POST" && (await isValidSession((await cookies()).get(SESSION_COOKIE)?.value));
  if (!(keyOk || sessionOk)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const results = await runDueTasks();
  const reminderResults = await runDueReminders();
  // Automation rules are condition-based — evaluated on every cron tick.
  const ruleResults = await runEnabledRules();
  return NextResponse.json({
    ranAt: new Date().toISOString(),
    ran: results.length,
    results,
    reminders: reminderResults,
    automations: ruleResults,
  });
}

export async function GET(request: Request) {
  return handle(request);
}

export async function POST(request: Request) {
  return handle(request);
}
