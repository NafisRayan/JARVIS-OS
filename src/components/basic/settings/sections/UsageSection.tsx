"use client";

import type { UsageShape } from "./api";

/** 30-day usage summary readout. */
export function UsageSection({ usage }: { usage: UsageShape | null }) {
  return (
    <>
      <h2 className="text-sm font-medium text-foreground">Usage (last 30 days)</h2>
      <p className="text-xs text-muted">
        {usage?.totals
          ? `${usage.totals.requests ?? 0} model calls · ${((usage.totals.promptTokens ?? 0) + (usage.totals.completionTokens ?? 0)).toLocaleString()} tokens`
          : "No usage recorded yet."}
      </p>
    </>
  );
}
