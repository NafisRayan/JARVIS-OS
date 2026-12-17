import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { UIMessage } from "ai";
import { passphrase } from "@/lib/auth";

/* Server-side approval expiry (draft-then-approve): an approval answered more
 * than 30 minutes after it was issued is turned into a denial, so a stale card
 * (reloaded tab, old device) can never execute the action — and an approval
 * replayed from client history with forged-fresh timestamps fails too (S1).
 *
 * The issuance time is server-trusted: when the server persists a transcript
 * (stream end, undo save) it stamps every not-yet-stamped approval part with
 * the server time plus an HMAC. Verification recomputes that HMAC over the
 * stored stamp; client-supplied metadata timestamps are never trusted. The
 * stamp rides inside the message's approval object, so it survives persistence
 * round-trips like the rest of the part. */

export const APPROVAL_TTL_MS = 30 * 60_000;

/** HMAC secret that binds tool approvals to this server (forged approvals
 * replayed from client history are rejected). */
export function toolApprovalSecret(): string {
  return process.env.TOOL_APPROVAL_SECRET || createHash("sha256").update(`jarvis-approvals:${passphrase()}`).digest("base64");
}

type ApprovalPart = { type: string; toolCallId?: string; state?: string; approval?: { id: string; approved?: boolean; reason?: string } };

/** Loosely typed view of an approval-bearing part. Parts cross the wire as
 * z.unknown(); this guard validates the fields the TTL logic relies on. */
type ApprovalPartView = {
  part: Record<string, unknown>;
  approval: Record<string, unknown>;
  approvalId: string;
  toolCallId: string;
};

function approvalPartOf(part: unknown): ApprovalPartView | null {
  if (!part || typeof part !== "object") return null;
  const p = part as Record<string, unknown>;
  const approval = p.approval;
  if (!approval || typeof approval !== "object") return null;
  const approvalId = (approval as Record<string, unknown>).id;
  if (typeof approvalId !== "string" || typeof p.toolCallId !== "string") return null;
  return { part: p, approval: approval as Record<string, unknown>, approvalId, toolCallId: p.toolCallId };
}

function approvalIdOf(part: unknown): string | null {
  return approvalPartOf(part)?.approvalId ?? null;
}

function signIssuance(secret: string, approvalId: string, toolCallId: string, issuedAt: number): string {
  return createHmac("sha256", secret)
    .update(JSON.stringify(["jarvis-approval-issued-v1", approvalId, toolCallId, String(issuedAt)]))
    .digest("base64url");
}

/** Server-signed issuance signature for an approval part. Exported for tests. */
export function signApprovalIssuance(secret: string, approvalId: string, toolCallId: string, issuedAt: number): string {
  return signIssuance(secret, approvalId, toolCallId, issuedAt);
}

function signatureValid(secret: string, approvalId: string, toolCallId: string, issuedAt: number, signature: unknown): boolean {
  if (typeof signature !== "string") return false;
  // Compare byte lengths: a 43-char multibyte string encodes to more bytes
  // than the 43-byte expected buffer, and timingSafeEqual throws (rather
  // than returning false) on mismatched lengths.
  const expected = Buffer.from(signIssuance(secret, approvalId, toolCallId, issuedAt));
  if (Buffer.byteLength(signature) !== expected.length) return false;
  return timingSafeEqual(expected, Buffer.from(signature));
}

/** True when any message carries an approval part — gates the persisted-
 * transcript lookup in the chat route so ordinary requests skip it. */
export function hasApprovalRequests(messages: UIMessage[]): boolean {
  return messages.some((m) => (m.parts as unknown[]).some((p) => approvalIdOf(p) !== null));
}

/** Stamp every not-yet-stamped approval part with the server time + HMAC.
 * Idempotent: already-stamped parts keep their original issuance time, so
 * later saves can never extend an approval's life. Called wherever the server
 * persists transcripts (stream-end save, undo PATCH). Pure. */
export function stampApprovalIssuedAt(messages: UIMessage[], secret: string, now = Date.now()): UIMessage[] {
  return messages.map((m) => {
    let changed = false;
    const parts = (m.parts as unknown[]).map((p) => {
      const view = approvalPartOf(p);
      if (!view) return p;
      if (typeof view.approval.issuedAt === "number" && Number.isFinite(view.approval.issuedAt)) return p;
      changed = true;
      return {
        ...view.part,
        approval: {
          ...view.approval,
          issuedAt: now,
          issuedAtSignature: signIssuance(secret, view.approvalId, view.toolCallId, now),
        },
      };
    });
    return changed ? ({ ...m, parts } as unknown as UIMessage) : m;
  });
}

/** ApprovalId → server-signed issuance time, for stamps whose HMAC verifies
 * (and whose time is sane: finite, not in the future beyond clock skew).
 * First occurrence wins — transcripts are chronological, so the earliest
 * stamped row is the original. Everything else (unstamped legacy approvals,
 * forged stamps, skewed times) is simply absent → callers fail closed. */
export function collectTrustedIssuances(messages: UIMessage[], secret: string, now = Date.now()): Map<string, number> {
  const trusted = new Map<string, number>();
  for (const m of messages) {
    for (const p of m.parts as unknown[]) {
      const view = approvalPartOf(p);
      if (!view || trusted.has(view.approvalId)) continue;
      const issuedAt = view.approval.issuedAt;
      if (typeof issuedAt !== "number" || !Number.isFinite(issuedAt) || issuedAt <= 0 || issuedAt - now > 60_000) continue;
      if (signatureValid(secret, view.approvalId, view.toolCallId, issuedAt, view.approval.issuedAtSignature)) {
        trusted.set(view.approvalId, issuedAt);
      }
    }
  }
  return trusted;
}

/** Turn approvals answered outside their server-signed TTL into denials.
 * Missing from `trustedIssuedAt` (unstamped, forged or unknown approvalId)
 * counts as expired — a replayed approval from client history must fail. */
export function expireStaleApprovals(
  messages: UIMessage[],
  opts: { trustedIssuedAt?: ReadonlyMap<string, number>; now?: number } = {},
): UIMessage[] {
  const now = opts.now ?? Date.now();
  const trusted = opts.trustedIssuedAt;
  return messages.map((m) => {
    if (m.role !== "assistant") return m;
    let changed = false;
    const parts = (m.parts as unknown as ApprovalPart[]).map((p) => {
      if (p.state === "approval-responded" && p.approval?.approved === true) {
        const issuedAt = trusted?.get(p.approval.id);
        const expired = issuedAt === undefined || issuedAt - now > 60_000 || now - issuedAt > APPROVAL_TTL_MS;
        if (!expired) return p;
        changed = true;
        return {
          ...p,
          approval: {
            ...p.approval,
            approved: false,
            reason:
              issuedAt === undefined
                ? "Approval rejected (missing or invalid server issuance timestamp)."
                : "Approval expired (older than 30 minutes).",
          },
        };
      }
      return p;
    });
    return changed ? ({ ...m, parts } as unknown as UIMessage) : m;
  });
}
