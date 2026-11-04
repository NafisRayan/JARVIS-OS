import { db } from "@/db";
import { usageLog } from "@/db/schema";

export type UsageEntry = {
  route: string;
  model?: string;
  promptTokens?: number;
  completionTokens?: number;
  durationMs?: number;
};

/** Persist one usage record; logging must never break the caller. */
export async function logUsage(entry: UsageEntry): Promise<void> {
  try {
    await db.insert(usageLog).values({
      route: entry.route,
      model: entry.model ?? "",
      promptTokens: entry.promptTokens ?? 0,
      completionTokens: entry.completionTokens ?? 0,
      durationMs: entry.durationMs ?? 0,
    });
  } catch {
    // Swallow — usage telemetry is best-effort.
  }
}
