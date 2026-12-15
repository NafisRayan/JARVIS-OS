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
