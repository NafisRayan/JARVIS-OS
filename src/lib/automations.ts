import { and, asc, eq, isNull, lt, or } from "drizzle-orm";
import { db } from "@/db";
import { automationRules, automationRuns } from "@/db/schema";
import { getChatModel } from "@/lib/ai";
import { createJarvisTools } from "@/lib/chat-tools";
import { ToolLoopAgent, stepCountIs } from "ai";

export type RuleRow = {
  id: number;
  name: string;
  whenText: string;
  thenText: string;
  triggerSource: string | null;
  enabled: boolean;
  lastCheckedAt: string | null;
  lastResult: string;
};

/** Best-effort run history: automation_runs may not exist until the user runs
 * drizzle-kit push, and losing a history row must never fail a rule run. */
async function recordRun(ruleId: number, ok: boolean, result: string): Promise<void> {
  try {
    await db.insert(automationRuns).values({ ruleId, ok, result: result.slice(0, 2000) });
  } catch {
    // table missing pre-push — skip history for this run
  }
}

export async function listRules(): Promise<RuleRow[]> {
  const rows = await db.select().from(automationRules).orderBy(asc(automationRules.id));
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    whenText: r.whenText,
    thenText: r.thenText,
    triggerSource: r.triggerSource,
    enabled: r.enabled,
    lastCheckedAt: r.lastCheckedAt ? r.lastCheckedAt.toISOString() : null,
    lastResult: r.lastResult,
  }));
}

export async function addRule(
  name: string,
  whenText: string,
  thenText: string,
  triggerSource?: string | null,
): Promise<RuleRow> {
  const [row] = await db
    .insert(automationRules)
    .values({ name, whenText, thenText, triggerSource: triggerSource ?? null })
    .returning();
  return {
    id: row.id,
    name: row.name,
    whenText: row.whenText,
    thenText: row.thenText,
    triggerSource: row.triggerSource,
    enabled: row.enabled,
    lastCheckedAt: null,
    lastResult: "",
  };
}

export async function updateRule(
  id: number,
  patch: { name?: string; whenText?: string; thenText?: string; triggerSource?: string | null; enabled?: boolean },
): Promise<RuleRow | null> {
  const [row] = await db
    .update(automationRules)
    .set(patch)
    .where(eq(automationRules.id, id))
    .returning();
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    whenText: row.whenText,
    thenText: row.thenText,
    triggerSource: row.triggerSource,
    enabled: row.enabled,
    lastCheckedAt: row.lastCheckedAt ? row.lastCheckedAt.toISOString() : null,
    lastResult: row.lastResult,
  };
}

export async function deleteRule(id: number): Promise<boolean> {
  const deleted = await db.delete(automationRules).where(eq(automationRules.id, id)).returning();
  return deleted.length > 0;
}

/**
 * Evaluate one rule: the agent inspects the user's live data with its tools and
 * executes the action if the trigger condition holds. Tool calls included, so
 * "then" can add todos, draft email, save memories, etc.
 */
export async function runRule(id: number): Promise<{ ok: boolean; result: string }> {
  const rows = await db.select().from(automationRules).where(eq(automationRules.id, id));
  const rule = rows[0];
  if (!rule) return { ok: false, result: "Rule not found." };
  try {
    const model = await getChatModel();
    // Headless: no one can approve here, so send/create/spend tools and MCP
    // servers are excluded (an injected email must never trigger a send).
    const tools = await createJarvisTools({ noApprovalUi: true });
    const agent = new ToolLoopAgent({
      id: "automation-rule",
      model,
      instructions:
        "You are JARVIS executing an automation rule for the user. " +
        "FIRST inspect the relevant data with your tools to decide whether the trigger condition holds. " +
        "If it holds, carry out the action with your tools (you may act multiple times). " +
        "If it does not hold, do nothing and say so. " +
        "Reply with a one-or-two-sentence spoken-style summary of what you did (or why you did nothing).",
      ...(tools ? { tools } : {}),
      stopWhen: stepCountIs(8),
    });
    const result = await agent.generate({
      prompt:
        `Automation rule "${rule.name}".\n` +
        `Trigger condition (WHEN): ${rule.whenText}\n` +
        `Action to take if the condition holds (THEN): ${rule.thenText}\n` +
        "Check the condition now and act accordingly.",
    });
    const text = result.text.trim() || "Nothing to report.";
    await db
      .update(automationRules)
      .set({ lastCheckedAt: new Date(), lastResult: text })
      .where(eq(automationRules.id, id));
    await recordRun(id, true, text);
    return { ok: true, result: text };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Rule evaluation failed.";
    await db
      .update(automationRules)
      .set({ lastCheckedAt: new Date(), lastResult: `Error: ${msg}` })
      .where(eq(automationRules.id, id))
      .catch(() => {});
    await recordRun(id, false, msg);
    return { ok: false, result: msg };
  }
}

/**
 * Evaluate rules fired by an incoming webhook: every enabled rule whose
 * triggerSource matches the hook's source runs immediately. Overlapping
 * deliveries for the same event can't double-run a rule — each run claims it
 * with a CAS on lastCheckedAt (60s window) before executing.
 */
export async function runTriggeredRules(
  source: string,
): Promise<Array<{ id: number; name: string; ok: boolean; result: string }>> {
  const normalized = source.trim().toLowerCase();
  if (!normalized) return [];
  const rows = await db
    .select()
    .from(automationRules)
    .where(and(eq(automationRules.enabled, true), eq(automationRules.triggerSource, normalized)));
  const out: Array<{ id: number; name: string; ok: boolean; result: string }> = [];
  for (const r of rows) {
    // Claim atomically (CAS on lastCheckedAt) so overlapping webhook deliveries
    // can't both pass the gate and execute the rule twice. NOTE: this claim
    // advances lastCheckedAt, which also feeds runEnabledRules' hourly gate —
    // a webhook delivery counts as the rule's check for the next hour BY
    // DESIGN (the rule just acted on the freshest possible signal).
    const claimed = await db
      .update(automationRules)
      .set({ lastCheckedAt: new Date() })
      .where(
        and(
          eq(automationRules.id, r.id),
          or(
            isNull(automationRules.lastCheckedAt),
            lt(automationRules.lastCheckedAt, new Date(Date.now() - 60 * 1000)),
          ),
        ),
      )
      .returning({ id: automationRules.id });
    if (!claimed.length) continue; // claimed by a recent cron tick or delivery
    const res = await runRule(r.id);
    out.push({ id: r.id, name: r.name, ok: res.ok, result: res.result });
  }
  return out;
}

export async function runEnabledRules(): Promise<Array<{ id: number; name: string; ok: boolean; result: string }>> {
  const rows = await db.select().from(automationRules).where(eq(automationRules.enabled, true));
  const out = [];
  const hourAgo = new Date(Date.now() - 60 * 60 * 1000);
  for (const r of rows) {
    // Cron ticks can be frequent — evaluate each rule at most hourly; "Run now"
    // uses runRule() directly and always executes.
    if (r.lastCheckedAt && r.lastCheckedAt.getTime() > hourAgo.getTime()) continue;
    // Claim atomically (CAS on lastCheckedAt) so overlapping cron invocations
    // can't both pass the hourly gate and execute the rule twice.
    const claimed = await db
      .update(automationRules)
      .set({ lastCheckedAt: new Date() })
      .where(
        and(
          eq(automationRules.id, r.id),
          or(isNull(automationRules.lastCheckedAt), lt(automationRules.lastCheckedAt, hourAgo)),
        ),
      )
      .returning({ id: automationRules.id });
    if (!claimed.length) continue; // another invocation claimed it
    const res = await runRule(r.id); // runRule records the automation_runs row
    out.push({ id: r.id, name: r.name, ok: res.ok, result: res.result });
  }
  return out;
}
