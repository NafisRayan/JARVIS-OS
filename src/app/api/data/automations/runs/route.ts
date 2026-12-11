import { NextResponse } from "next/server";
import { connection } from "next/server";
import { cookies } from "next/headers";
import { desc, eq } from "drizzle-orm";
import { SESSION_COOKIE, isValidSession } from "@/lib/auth";
import { db } from "@/db";
import { automationRules, automationRuns } from "@/db/schema";

async function requireSession(): Promise<boolean> {
  return isValidSession((await cookies()).get(SESSION_COOKIE)?.value);
}

export async function GET() {
  await connection();
  if (!(await requireSession())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  let runs: Array<{
    id: number;
    ruleId: number;
    ruleName: string;
    ok: boolean;
    result: string;
    createdAt: string;
  }> = [];
  try {
    const rows = await db
      .select({
        id: automationRuns.id,
        ruleId: automationRuns.ruleId,
        ruleName: automationRules.name,
        ok: automationRuns.ok,
        result: automationRuns.result,
        createdAt: automationRuns.createdAt,
      })
      .from(automationRuns)
      .innerJoin(automationRules, eq(automationRuns.ruleId, automationRules.id))
      .orderBy(desc(automationRuns.id))
      .limit(30);
    runs = rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
  } catch {
    // automation_runs missing until drizzle-kit push — degrade to empty.
  }
  return NextResponse.json({ runs });
}
