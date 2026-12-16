import { NextResponse, connection } from "next/server";
import os from "node:os";
import { execFileSync } from "node:child_process";
import { desc } from "drizzle-orm";
import { db } from "@/db";
import { scheduledTasks } from "@/db/schema";
import { installLogCapture, recentLogs, scrub } from "@/lib/logbuf";
import { getActiveProvider } from "@/lib/providers";
import { checkProviderHealth } from "@/lib/provider-health";
import { tableSizes } from "@/lib/storage-stats";
import { requireSession, unauthorized } from "@/lib/route-auth";
import pkg from "../../../../package.json";

installLogCapture();

let sha: string | null | undefined;
function gitSha(): string | null {
  if (sha !== undefined) return sha;
  sha = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? null;
  if (!sha) {
    try {
      sha = execFileSync("git", ["rev-parse", "--short", "HEAD"], { timeout: 2000, windowsHide: true }).toString().trim();
    } catch {
      sha = null;
    }
  }
  return sha;
}

/** Diagnostics + problem report (OGAM DebugLogs / DeviceInfo). Everything
 * returned is scrubbed of keys, tokens and the passphrase. */
export async function GET() {
  await connection();
  if (!(await requireSession())) return unauthorized();
  const provider = await getActiveProvider();
  const health = provider.baseUrl ? await checkProviderHealth(provider) : { ok: false, latencyMs: 0, error: "not configured" };
  let lastCron: string | null = null;
  try {
    const [t] = await db.select({ at: scheduledTasks.lastRunAt }).from(scheduledTasks).orderBy(desc(scheduledTasks.lastRunAt)).limit(1);
    lastCron = t?.at?.toISOString() ?? null;
  } catch {
    /* ignore */
  }
  const tables = await tableSizes();
  const report = {
    app: { name: pkg.name, version: pkg.version, commit: gitSha() },
    runtime: {
      node: process.version,
      platform: `${os.type()} ${os.release()} (${os.arch()})`,
      cpus: os.cpus().length,
      memoryGB: Math.round((os.totalmem() / 1024 ** 3) * 10) / 10,
      uptimeMin: Math.round(process.uptime() / 60),
      db: process.env.DATABASE_URL ? "postgres" : "pglite",
      dbBytes: tables.reduce((n, t) => n + t.bytes, 0),
      vercel: Boolean(process.env.VERCEL),
    },
    provider: { name: provider.name, kind: provider.kind, model: provider.model, health },
    lastCron,
    logs: recentLogs(),
  };
  return NextResponse.json(JSON.parse(scrub(JSON.stringify(report))));
}
