import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { connection } from "next/server";
import { desc, gte, sql } from "drizzle-orm";
import { db } from "@/db";
import { usageLog } from "@/db/schema";
import { SESSION_COOKIE, isValidSession } from "@/lib/auth";

/** Last 30 days of usage: totals plus per-day and per-route breakdowns. */
export async function GET() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!(await isValidSession(token))) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  await connection();

  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

  const [totals] = await db
    .select({
      requests: sql<number>`count(*)::int`,
      promptTokens: sql<number>`coalesce(sum(${usageLog.promptTokens}), 0)::int`,
      completionTokens: sql<number>`coalesce(sum(${usageLog.completionTokens}), 0)::int`,
    })
    .from(usageLog)
    .where(gte(usageLog.createdAt, since));

  const byDay = await db
    .select({
      day: sql<string>`to_char(${usageLog.createdAt}, 'YYYY-MM-DD')`,
      requests: sql<number>`count(*)::int`,
      promptTokens: sql<number>`coalesce(sum(${usageLog.promptTokens}), 0)::int`,
      completionTokens: sql<number>`coalesce(sum(${usageLog.completionTokens}), 0)::int`,
    })
    .from(usageLog)
    .where(gte(usageLog.createdAt, since))
    .groupBy(sql`to_char(${usageLog.createdAt}, 'YYYY-MM-DD')`)
    .orderBy(sql`to_char(${usageLog.createdAt}, 'YYYY-MM-DD') desc`);

  const byRoute = await db
    .select({
      route: usageLog.route,
      requests: sql<number>`count(*)::int`,
      promptTokens: sql<number>`coalesce(sum(${usageLog.promptTokens}), 0)::int`,
      completionTokens: sql<number>`coalesce(sum(${usageLog.completionTokens}), 0)::int`,
      avgDurationMs: sql<number>`coalesce(round(avg(${usageLog.durationMs})), 0)::int`,
    })
    .from(usageLog)
    .where(gte(usageLog.createdAt, since))
    .groupBy(usageLog.route)
    .orderBy(desc(sql`count(*)`));

  return NextResponse.json({
    since: since.toISOString(),
    totals: totals ?? { requests: 0, promptTokens: 0, completionTokens: 0 },
    byDay,
    byRoute,
  });
}
