import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createTables } from "./helpers/ddl";
import type { CodingStreamEvent } from "@/lib/coding-agent";

process.env.DATABASE_URL = "pglite:";

/* Harness stream parts the tests script per turn. Shapes mirror the real
 * fullStream members the drive loop consumes. */
type MockPart = Record<string, unknown>;

const streamQueue: MockPart[][] = [];
const readQueue: MockPart[][] = [];
const approvalResponses: Array<Record<string, unknown>> = [];

function partsToStream(parts: MockPart[]) {
  return {
    fullStream: (async function* () {
      for (const part of parts) yield part;
    })(),
    usage: Promise.resolve({ inputTokens: 10, outputTokens: 5 }),
  };
}

vi.mock("@/lib/providers", async () => {
  const actual = await vi.importActual<typeof import("@/lib/providers")>("@/lib/providers");
  return {
    ...actual,
    PROVIDER_NOT_CONFIGURED: actual.PROVIDER_NOT_CONFIGURED,
    getActiveProvider: async () =>
      ({
        id: 1,
        name: "OpenRouter",
        kind: "openrouter",
        baseUrl: "https://openrouter.ai/api/v1/",
        apiKey: "sk-test",
        model: "test-model",
        embeddingsModel: "",
        imageModel: "",
        videoModel: "",
        visionCapable: false,
        toolCapable: true,
        reasoningCapable: true,
        contextWindow: 100_000,
        params: {},
      }) as never,
    isProviderConfigured: () => true,
  };
});

vi.mock("@/lib/usage", () => ({ logUsage: vi.fn().mockResolvedValue(undefined) }));

vi.mock("@vercel/sandbox", () => ({
  Sandbox: {
    getOrCreate: vi.fn().mockResolvedValue({
      name: "sbx_test",
      domain: () => "http://preview.test",
    }),
  },
}));

vi.mock("@ai-sdk/sandbox-vercel", () => ({
  createVercelNetworkSandboxSessionFromNativeSandbox: vi.fn().mockReturnValue({}),
}));

vi.mock("@ai-sdk/harness-pi", () => ({
  createPi: vi.fn().mockReturnValue({}),
}));

vi.mock("@ai-sdk/harness/agent", () => ({
  HarnessAgent: class {
    constructor(public options: Record<string, unknown>) {}
    async createSession() {
      return { sessionId: "sess_test_1" };
    }
    async sendToolApprovalResponses(input: { responses: Array<Record<string, unknown>> }) {
      approvalResponses.push(...input.responses);
    }
    async drive() {
      return { outcome: "completed" };
    }
    async readStream() {
      if (failRead) throw new Error("harness exploded mid-stream");
      return partsToStream(readQueue.shift() ?? []);
    }
    async stream() {
      return partsToStream(streamQueue.shift() ?? []);
    }
  },
}));

beforeAll(async () => {
  // runTurnDrive refuses to run without sandbox credentials.
  process.env.VERCEL_OIDC_TOKEN = "oidc_test_token";
  const { db } = await import("@/db");
  await createTables(db);
});

beforeEach(async () => {
  streamQueue.length = 0;
  readQueue.length = 0;
  approvalResponses.length = 0;
  failRead = false;
  const { db } = await import("@/db");
  const { codingMessages, codingWorkspaces } = await import("@/db/schema");
  await db.delete(codingMessages);
  await db.delete(codingWorkspaces);
});

async function seedWorkspace(approvalMode = "strict") {
  const { createWorkspace } = await import("@/lib/coding-agent");
  return createWorkspace({ name: "Approval Test", approvalMode: approvalMode as "strict" });
}

async function workspaceById(id: number) {
  const { getWorkspace } = await import("@/lib/coding-agent");
  return getWorkspace(id);
}

let failRead = false;

describe("strict-mode approval flow", () => {
  it("a strict turn that hits a gated call suspends into waiting-approval instead of faking success", async () => {
    const ws = await seedWorkspace();
    streamQueue.push([
      {
        type: "tool-call",
        toolCallId: "c1",
        toolName: "bash",
        input: { command: "npm test" },
      },
      {
        type: "tool-approval-request",
        approvalId: "ap1",
        toolCall: { toolCallId: "c1", toolName: "bash", input: { command: "npm test" } },
      },
    ]);

    const { streamCodingTurn } = await import("@/lib/coding-agent");
    const events: CodingStreamEvent[] = [];
    for await (const ev of streamCodingTurn({ workspaceId: ws.id, prompt: "run tests" })) events.push(ev);

    const done = events.find((e) => e.type === "done") as Extract<CodingStreamEvent, { type: "done" }>;
    expect(done.pendingApproval).toEqual([
      { approvalId: "ap1", toolCallId: "c1", name: "bash", input: { command: "npm test" } },
    ]);
    expect(events.some((e) => e.type === "approval-request")).toBe(true);

    const after = await workspaceById(ws.id);
    expect(after?.status).toBe("waiting-approval");
    expect(after?.pendingApproval).toEqual([
      { approvalId: "ap1", toolCallId: "c1", name: "bash", input: { command: "npm test" } },
    ]);

    // No fake success: only the user prompt is persisted, never "Completed.".
    const { listWorkspaceMessages } = await import("@/lib/coding-agent");
    const rows = await listWorkspaceMessages(ws.id);
    expect(rows).toHaveLength(1);
    expect(rows[0].role).toBe("user");
  });

  it("approving records the decision and a prompt-less drive finishes the turn", async () => {
    const ws = await seedWorkspace();
    const { updateWorkspace } = await import("@/lib/coding-agent");
    await updateWorkspace(ws.id, {
      status: "waiting-approval",
      pendingApproval: [{ approvalId: "ap1", toolCallId: "c1", name: "bash", input: { command: "npm test" } }],
    });
    readQueue.push([
      { type: "tool-result", toolCallId: "c1", toolName: "bash", output: "tests passed" },
      { type: "text-delta", text: "All green." },
    ]);

    const { streamApprovalTurn } = await import("@/lib/coding-agent");
    const events: CodingStreamEvent[] = [];
    for await (const ev of streamApprovalTurn({
      workspaceId: ws.id,
      approval: { approvalId: "ap1", approved: true },
    })) events.push(ev);

    expect(approvalResponses).toEqual([{ approvalId: "ap1", approved: true, reason: undefined }]);
    expect(events.some((e) => e.type === "text-delta")).toBe(true);
    const done = events.find((e) => e.type === "done") as Extract<CodingStreamEvent, { type: "done" }>;
    expect(done.pendingApproval).toBeUndefined();

    const after = await workspaceById(ws.id);
    expect(after?.status).toBe("running");
    expect(after?.pendingApproval).toBeNull();

    const { listWorkspaceMessages } = await import("@/lib/coding-agent");
    const rows = await listWorkspaceMessages(ws.id);
    const last = rows.at(-1);
    expect(last?.role).toBe("assistant");
    expect(last?.content).toBe("All green.");
  });

  it("rejects a second concurrent turn on the same workspace and an approval without a pending turn", async () => {
    const { streamCodingTurn, streamApprovalTurn } = await import("@/lib/coding-agent");
    const concurrent = await seedWorkspace();

    // Two drives racing on the same workspace: the in-process guard rejects
    // the second regardless of persisted status.
    const first = streamCodingTurn({ workspaceId: concurrent.id, prompt: "first" });
    const second = streamCodingTurn({ workspaceId: concurrent.id, prompt: "second" });
    const outcomes = await Promise.all([first.next(), second.next()]);
    const errors = outcomes.map((outcome) => outcome.value as CodingStreamEvent);
    expect(errors.some((e) => e.type === "error" && /already streaming/.test(e.message))).toBe(true);

    const idle = await seedWorkspace();
    const approvalEvents: CodingStreamEvent[] = [];
    for await (const ev of streamApprovalTurn({
      workspaceId: idle.id,
      approval: { approvalId: "apX", approved: true },
    })) approvalEvents.push(ev);
    expect(approvalEvents[0]).toMatchObject({ type: "error", message: expect.stringContaining("No approval is pending") });
  });

  it("preserves persisted approvals when a resumed turn errors mid-stream", async () => {
    const ws = await seedWorkspace();
    const { updateWorkspace, streamApprovalTurn } = await import("@/lib/coding-agent");
    const card = { approvalId: "apE", toolCallId: "tcE", name: "bash", input: { command: "ls" } };
    await updateWorkspace(ws.id, { status: "waiting-approval", pendingApproval: [card] });
    failRead = true;

    const events: CodingStreamEvent[] = [];
    for await (const ev of streamApprovalTurn({
      workspaceId: ws.id,
      approval: { approvalId: "apE", approved: true },
    })) events.push(ev);

    expect(events.some((e) => e.type === "error")).toBe(true);
    const after = await workspaceById(ws.id);
    expect(after?.status).toBe("waiting-approval");
    expect(after?.pendingApproval).toEqual([card]);
  });

  it("rejects a concurrent approval drive while another turn is streaming", async () => {
    const ws = await seedWorkspace();
    const { updateWorkspace, streamApprovalTurn } = await import("@/lib/coding-agent");
    await updateWorkspace(ws.id, { status: "waiting-approval", pendingApproval: [{ approvalId: "apD", toolCallId: "tcD", name: "bash", input: {} }] });

    const first = streamApprovalTurn({ workspaceId: ws.id, approval: { approvalId: "apD", approved: true } });
    const second = streamApprovalTurn({ workspaceId: ws.id, approval: { approvalId: "apD", approved: true } });
    const outcomes = await Promise.all([first.next(), second.next()]);
    const errors = outcomes.map((outcome) => outcome.value as CodingStreamEvent);
    expect(errors.some((e) => e.type === "error" && /already streaming/.test(e.message))).toBe(true);
    // The winner stays paused mid-turn; return() runs its finally so the
    // activeTurns entry is cleaned up for any later test in this file.
    await first.return(undefined).catch(() => {});
  });

  it("allows follow-up prompts after a completed turn (status running does not block)", async () => {
    const ws = await seedWorkspace();
    const { updateWorkspace, streamCodingTurn } = await import("@/lib/coding-agent");
    await updateWorkspace(ws.id, { status: "running" });
    streamQueue.push([{ type: "text-delta", text: "second turn ok" }]);

    const events: CodingStreamEvent[] = [];
    for await (const ev of streamCodingTurn({ workspaceId: ws.id, prompt: "again" })) events.push(ev);
    expect(events.some((e) => e.type === "done")).toBe(true);
  });
});
