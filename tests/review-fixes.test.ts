import { beforeAll, describe, expect, it, vi } from "vitest";
import type { UIMessage } from "ai";

process.env.DATABASE_URL = "pglite:";

const toolCalls = vi.hoisted(() => ({ args: [] as unknown[] }));
vi.mock("@/lib/chat-tools", async (orig) => {
  const real = await orig<typeof import("@/lib/chat-tools")>();
  return {
    ...real,
    createJarvisTools: vi.fn(async (ctx?: unknown) => {
      toolCalls.args.push(ctx);
      return {};
    }),
  };
});
vi.mock("@/lib/ai", () => ({ getChatModel: vi.fn(async () => ({ invalid: "model" })) }));

type Db = (typeof import("@/db"))["db"];
let db: Db;

beforeAll(async () => {
  db = (await import("@/db")).db;
  const { createTables } = await import("./helpers/ddl");
  await createTables(db as never);
});

describe("final review fixes", () => {
  it("C1: automation rules run without approval-gated or MCP tools", async () => {
    const a = await import("@/lib/automations");
    const rule = await a.addRule("r", "always", "email the boss");
    await a.runRule(rule.id);
    expect(toolCalls.args.at(-1)).toEqual({ noApprovalUi: true });
  });

  it("run_code and generate_video need approval", async () => {
    const { APPROVAL_TOOLS } = await import("@/lib/chat-tools");
    expect(APPROVAL_TOOLS).toEqual(expect.arrayContaining(["run_code", "generate_video", "send_email"]));
  });

  it("I1: new MCP servers gate every tool by default", async () => {
    const { McpInput } = await import("@/lib/mcp");
    expect(McpInput.parse({ name: "x", url: "https://x.example/mcp" }).writeTools).toEqual(["*"]);
  });

  it("I3: one wrong pairing guess burns every live code", async () => {
    const d = await import("@/lib/devices");
    const { code } = await d.createPairCode();
    const wrong = code === "000000" ? "000001" : "000000";
    expect(await d.redeemPairCode(wrong, {})).toBeNull();
    expect(await d.redeemPairCode(code, {})).toBeNull();
  });

  it("I4: parallel wrong passphrases still trip the lockout", async () => {
    const g = await import("@/lib/auth-guard");
    await g.recordSuccess();
    const now = Date.now();
    const results = await Promise.all(Array.from({ length: 6 }, () => g.recordFailure(now)));
    expect(results.filter((r) => r > 0)).toHaveLength(1);
    expect(await g.lockedFor(now + 1000)).toBeGreaterThan(0);
    await g.recordSuccess();
  });

  it("I5: revoking a device deletes its push subscriptions", async () => {
    const d = await import("@/lib/devices");
    const { pushSubscriptions } = await import("@/db/schema");
    const { code } = await d.createPairCode();
    const r = (await d.redeemPairCode(code, {}))!;
    await db.insert(pushSubscriptions).values({ endpoint: "https://push.example/a", p256dh: "k", auth: "a", deviceId: r.deviceId });
    await db.insert(pushSubscriptions).values({ endpoint: "https://push.example/b", p256dh: "k", auth: "a" });
    await d.revokeDevice(r.deviceId);
    expect((await db.select().from(pushSubscriptions)).map((s) => s.endpoint)).toEqual(["https://push.example/b"]);
  });

  it("I6: storage cleanup never deletes gallery images", async () => {
    const { generatedImages } = await import("@/db/schema");
    const [img] = await db
      .insert(generatedImages)
      .values({ prompt: "old", mode: "programmatic", mime: "image/svg+xml", data: "<svg/>", createdAt: new Date(Date.now() - 90 * 86_400_000) })
      .returning();
    const s = await import("@/lib/storage-stats");
    const out = await s.cleanupOrphans();
    expect(out.deleted).not.toHaveProperty("images");
    expect((await db.select().from(generatedImages)).some((r) => r.id === img.id)).toBe(true);
  });

  it("I7: compaction counts tool payloads and a fixed allowance", async () => {
    const c = await import("@/lib/compaction");
    const tool = { id: "t", role: "assistant", parts: [{ type: "tool-web_search", toolCallId: "1", state: "output-available", input: { q: "x" }, output: "y".repeat(8000) }] } as unknown as UIMessage;
    expect(c.estimateMessages([tool])).toBeGreaterThan(c.FIXED_ALLOWANCE + 1900);
  });

  it("I8: approvals answered after 30 minutes become denials server-side", async () => {
    const { expireStaleApprovals, collectTrustedIssuances, stampApprovalIssuedAt, toolApprovalSecret, APPROVAL_TTL_MS } =
      await import("@/lib/approvals");
    // Parts cross the API as untyped wire data; one accessor localizes that.
    const approvalOf = (msg: UIMessage): Record<string, unknown> =>
      (msg.parts as Array<{ approval?: Record<string, unknown> }>)[0]?.approval ?? {};
    const msg = (approval: Record<string, unknown>) =>
      ({
        id: "a",
        role: "assistant",
        metadata: { createdAt: Date.now() },
        parts: [{ type: "tool-send_email", toolCallId: "t", state: "approval-responded", input: {}, approval }],
      }) as unknown as UIMessage;
    const secret = toolApprovalSecret();
    const now = Date.now();
    const staleRows = stampApprovalIssuedAt([msg({ id: "ap", approved: true })], secret, now - APPROVAL_TTL_MS - 1000);
    const stale = expireStaleApprovals(staleRows, {
      trustedIssuedAt: collectTrustedIssuances(staleRows, secret, now),
      now,
    });
    expect(approvalOf(stale[0]).approved).toBe(false);
    const fresh = stampApprovalIssuedAt([msg({ id: "ap", approved: true })], secret, now - 1000);
    expect(expireStaleApprovals(fresh, { trustedIssuedAt: collectTrustedIssuances(fresh, secret, now), now })).toEqual(fresh);
  });
});
