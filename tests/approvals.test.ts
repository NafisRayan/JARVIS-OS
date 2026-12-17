import type { UIMessage } from "ai";
import { beforeAll, describe, expect, it } from "vitest";

process.env.DATABASE_URL = "pglite:";

beforeAll(async () => {
  const { db } = await import("@/db");
  const { createTables } = await import("./helpers/ddl");
  await createTables(db as never);
});

describe("draft-then-approve (4.5)", () => {
  it("gates side-effect tools and includes the new utility tools", async () => {
    const { createJarvisToolsWithMeta, APPROVAL_TOOLS } = await import("@/lib/chat-tools");
    const { tools, gated } = await createJarvisToolsWithMeta({});
    for (const name of APPROVAL_TOOLS) {
      expect(gated.has(name)).toBe(true);
      // run_code exists only when code execution is enabled in Settings
      if (name !== "run_code") expect(name in tools).toBe(true);
    }
    for (const name of ["calculator", "get_current_datetime", "get_device_info", "read_inbox", "send_email", "make_film"]) {
      expect(name in tools).toBe(true);
    }
    expect(gated.has("create_email_draft")).toBe(false);
  });

  it("leaves gated tools out where there is no approval UI (Telegram)", async () => {
    const { createJarvisToolsWithMeta, APPROVAL_TOOLS } = await import("@/lib/chat-tools");
    const { tools, gated } = await createJarvisToolsWithMeta({ noApprovalUi: true });
    for (const name of APPROVAL_TOOLS) expect(name in tools).toBe(false);
    expect(gated.size).toBe(0);
    expect("create_email_draft" in tools).toBe(true);
  });

  it("calculator tool returns exact results and refuses code", async () => {
    const { createJarvisTools } = await import("@/lib/chat-tools");
    const tools = (await createJarvisTools({})) as unknown as Record<string, { execute: (i: unknown, o: unknown) => Promise<unknown> }>;
    expect(await tools.calculator.execute({ expression: "2^10" }, {})).toEqual({ expression: "2^10", result: 1024 });
    expect(await tools.calculator.execute({ expression: "process.exit()" }, {})).toHaveProperty("error");
  });

  it("agent wires toolApproval for gated tools only", async () => {
    const { createJarvisAgent } = await import("@/lib/jarvis-agent");
    const provider = {
      id: null,
      name: "Test",
      kind: "other" as const,
      baseUrl: "https://prov.example/v1",
      apiKey: "k",
      model: "m",
      embeddingsModel: "",
      imageModel: "",
      videoModel: "",
      visionCapable: false,
      toolCapable: true,
      reasoningCapable: false,
      contextWindow: 128000,
      params: { temperature: 0.3 },
    };
    const agent = (await createJarvisAgent("hello", "chat", provider)) as unknown as {
      settings: { toolApproval?: (a: { toolCall: { toolName: string } }) => unknown; temperature?: number };
    };
    const approve = agent.settings.toolApproval!;
    expect(approve({ toolCall: { toolName: "send_email" } })).toBe("user-approval");
    expect(approve({ toolCall: { toolName: "web_search" } })).toBeUndefined();
    expect(agent.settings.temperature).toBe(0.3);
  });
});

describe("approval issuance stamps (S1)", () => {
  // Parts cross the API as untyped wire data; one accessor localizes that.
  const approvalOf = (msg: UIMessage): Record<string, unknown> =>
    (msg.parts as Array<{ approval?: Record<string, unknown> }>)[0]?.approval ?? {};

  const approvalMsg = (approval: Record<string, unknown>, toolCallId = "t1") =>
    ({
      id: "a1",
      role: "assistant",
      metadata: { createdAt: 0 },
      parts: [{ type: "tool-send_email", toolCallId, state: "approval-responded", input: {}, approval }],
    }) as unknown as UIMessage;

  const stampOf = (msg: UIMessage): Record<string, unknown> => ({
    issuedAt: approvalOf(msg).issuedAt,
    issuedAtSignature: approvalOf(msg).issuedAtSignature,
  });

  it("stamps unstamped approvals at persistence time, once", async () => {
    const { stampApprovalIssuedAt, toolApprovalSecret } = await import("@/lib/approvals");
    const secret = toolApprovalSecret();
    const unstamped = approvalMsg({ id: "ap1", approved: true });
    const now = 1_000_000;
    const [stamped] = stampApprovalIssuedAt([unstamped], secret, now);
    expect(approvalOf(stamped).issuedAt).toBe(now);
    // Idempotent: a later save never refreshes the original issuance time.
    const [restamped] = stampApprovalIssuedAt([stamped], secret, now + 500_000);
    expect(approvalOf(restamped).issuedAt).toBe(now);
  });

  it("multibyte forged signature is denied without throwing (timingSafeEqual length)", async () => {
    const { expireStaleApprovals, collectTrustedIssuances, toolApprovalSecret } = await import("@/lib/approvals");
    const secret = toolApprovalSecret();
    const now = 10_000_000;
    // A client can persist a numeric issuedAt (stamping skips it) plus a
    // 43-char multibyte signature — 86 bytes once buffered. This must be
    // denied, never crash the chat route with ERR_CRYPTO_TIMING_SAFE_EQUAL_LENGTH.
    const poisoned = { id: "ap-poison", issuedAt: now - 1000, issuedAtSignature: "é".repeat(43) };
    const trusted = collectTrustedIssuances([approvalMsg(poisoned)], secret, now);
    expect(trusted.has("ap-poison")).toBe(false);
    const [denied] = expireStaleApprovals([approvalMsg({ ...poisoned, approved: true })], {
      trustedIssuedAt: trusted,
      now,
    });
    expect(approvalOf(denied).approved).toBe(false);
  });

  it("replay: old signed approval is denied even when client metadata claims fresh", async () => {
    const { expireStaleApprovals, collectTrustedIssuances, stampApprovalIssuedAt, toolApprovalSecret, APPROVAL_TTL_MS } =
      await import("@/lib/approvals");
    const secret = toolApprovalSecret();
    const now = 10_000_000;
    // Server stamped the approval 31 minutes ago (persisted transcript).
    const [oldRow] = stampApprovalIssuedAt([approvalMsg({ id: "ap-old" })], secret, now - APPROVAL_TTL_MS - 1000);
    const trusted = collectTrustedIssuances([oldRow], secret, now);
    // Client replays it with forged-fresh metadata; the signed issuance time wins.
    const replayed = approvalMsg({ id: "ap-old", approved: true, ...stampOf(oldRow) });
    const [denied] = expireStaleApprovals([replayed], { trustedIssuedAt: trusted, now });
    expect(approvalOf(denied).approved).toBe(false);
    expect(String(approvalOf(denied).reason)).toContain("expired");
  });

  it("approvals without a trusted stamp are denied (replayed, forged or legacy)", async () => {
    const { expireStaleApprovals, collectTrustedIssuances, signApprovalIssuance, toolApprovalSecret } = await import(
      "@/lib/approvals"
    );
    const secret = toolApprovalSecret();
    const now = 10_000_000;
    const noTrustedMap = expireStaleApprovals([approvalMsg({ id: "ap-x", approved: true })], { now });
    expect(approvalOf(noTrustedMap[0]).approved).toBe(false);

    // Forged: genuine stamp copied onto a different approvalId fails HMAC.
    const genuine = { id: "ap-real", issuedAt: now - 1000, issuedAtSignature: signApprovalIssuance(secret, "ap-real", "t1", now - 1000) };
    const forged = { ...genuine, id: "ap-fake" };
    const trusted = collectTrustedIssuances(
      [approvalMsg(genuine), approvalMsg(forged)],
      secret,
      now,
    );
    expect(trusted.has("ap-real")).toBe(true);
    expect(trusted.has("ap-fake")).toBe(false);
    const [denied] = expireStaleApprovals([approvalMsg({ ...forged, approved: true })], { trustedIssuedAt: trusted, now });
    expect(approvalOf(denied).approved).toBe(false);
  });

  it("fresh signed approval passes the TTL check", async () => {
    const { expireStaleApprovals, collectTrustedIssuances, stampApprovalIssuedAt, toolApprovalSecret } = await import(
      "@/lib/approvals"
    );
    const secret = toolApprovalSecret();
    const now = 10_000_000;
    const [row] = stampApprovalIssuedAt([approvalMsg({ id: "ap-new" })], secret, now - 1000);
    const trusted = collectTrustedIssuances([row], secret, now);
    const approved = approvalMsg({ id: "ap-new", approved: true, ...stampOf(row) });
    expect(expireStaleApprovals([approved], { trustedIssuedAt: trusted, now })).toEqual([approved]);
  });
});
