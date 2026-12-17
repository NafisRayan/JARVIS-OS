import type { UIMessage } from "ai";

/* Server-side approval expiry (draft-then-approve): an approval answered more
 * than 30 minutes after the request was issued is turned into a denial, so a
 * stale card (reloaded tab, old device) can never execute the action. The
 * request time is the assistant message's server-stamped metadata.createdAt. */

export const APPROVAL_TTL_MS = 30 * 60_000;

type ApprovalPart = { type: string; state?: string; approval?: { id: string; approved?: boolean; reason?: string } };

export function expireStaleApprovals(messages: UIMessage[], now = Date.now()): UIMessage[] {
  return messages.map((m) => {
    if (m.role !== "assistant") return m;
    const createdAt = Number((m.metadata as { createdAt?: number } | undefined)?.createdAt ?? NaN);
    const missingOrInvalid = !Number.isFinite(createdAt) || createdAt <= 0 || createdAt - now > 60_000;
    const expired = missingOrInvalid || now - createdAt > APPROVAL_TTL_MS;
    if (!expired) return m;
    let changed = false;
    const parts = (m.parts as unknown as ApprovalPart[]).map((p) => {
      if (p.state === "approval-responded" && p.approval?.approved === true) {
        changed = true;
        return {
          ...p,
          approval: {
            ...p.approval,
            approved: false,
            reason: missingOrInvalid
              ? "Approval rejected (missing or invalid timestamp)."
              : "Approval expired (older than 30 minutes).",
          },
        };
      }
      return p;
    });
    return changed ? ({ ...m, parts } as unknown as UIMessage) : m;
  });
}
