import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createTables } from "./helpers/ddl";

process.env.DATABASE_URL = "pglite:";

let mockSession = true;
let mockOwner = true;

vi.mock("@/lib/route-auth", async () => {
  const actual = await vi.importActual<typeof import("@/lib/route-auth")>("@/lib/route-auth");
  return {
    ...actual,
    requireSession: async () => mockSession,
    requireOwner: async () => mockOwner,
  };
});

beforeAll(async () => {
  const { db } = await import("@/db");
  await createTables(db);
});

beforeEach(async () => {
  mockSession = true;
  mockOwner = true;
  const { db } = await import("@/db");
  const { codingMessages, codingWorkspaces } = await import("@/db/schema");
  await db.delete(codingMessages);
  await db.delete(codingWorkspaces);
});

describe("Pi coding agent core helpers", () => {
  it("detects Vercel Sandbox configuration via OIDC or explicit credentials", async () => {
    const { isSandboxConfigured } = await import("@/lib/coding-agent");
    expect(isSandboxConfigured({})).toBe(false);
    expect(isSandboxConfigured({ VERCEL_OIDC_TOKEN: "oidc_tok" })).toBe(true);
    expect(
      isSandboxConfigured({
        VERCEL_TOKEN: "tok",
        VERCEL_TEAM_ID: "team_1",
        VERCEL_PROJECT_ID: "prj_1",
      }),
    ).toBe(true);
    expect(isSandboxConfigured({ VERCEL_TOKEN: "tok" })).toBe(false);
  });

  it("normalizes user message parts so text precedes images for Pi", async () => {
    const { normalizeUserPartsForPi } = await import("@/lib/coding-agent");
    const parts = [
      { type: "image", data: "abc" },
      { type: "text", text: "first" },
      { type: "image", data: "def" },
      { type: "text", text: "second" },
    ];
    expect(normalizeUserPartsForPi(parts).map((p) => p.type)).toEqual(["text", "text", "image", "image"]);
  });

  it("maps active provider into isolated Pi provider config + env", async () => {
    const { buildPiProviderConfig } = await import("@/lib/coding-agent");
    const cfg = buildPiProviderConfig({
      id: 1,
      name: "OpenRouter",
      kind: "openrouter",
      baseUrl: "https://openrouter.ai/api/v1/",
      apiKey: "sk-test-secret",
      model: "anthropic/claude-sonnet-4",
      embeddingsModel: "",
      imageModel: "",
      videoModel: "",
      visionCapable: true,
      toolCapable: true,
      reasoningCapable: true,
      contextWindow: 200_000,
      params: {},
    });

    expect(cfg.modelId).toBe("jarvis/anthropic/claude-sonnet-4");
    expect(cfg.providers.jarvis.baseUrl).toBe("https://openrouter.ai/api/v1");
    expect(cfg.providers.jarvis.apiKey).toBe("sk-test-secret");
    expect(cfg.env.JARVIS_CODING_API_KEY).toBe("sk-test-secret");
    expect(cfg.env.OPENAI_API_KEY).toBe("sk-test-secret");
    // auth.provider must be a builtin credential family on this harness.
    expect(cfg.authProvider).toBe("openai");
    expect(cfg.providers.jarvis.api).toBe("openai-completions");
  });

  it("builds granular approval policies for auto, safe, and strict modes", async () => {
    const { buildApprovalPolicy } = await import("@/lib/coding-agent");
    expect(buildApprovalPolicy("auto")).toEqual({ status: "not-applicable" });

    const safe = buildApprovalPolicy("safe");
    expect(safe.status).toBe("approved");
    expect(safe.overrides?.bashCommands?.rules?.length).toBeGreaterThanOrEqual(5);

    const strict = buildApprovalPolicy("strict");
    expect(strict.overrides?.bashCommands?.status).toBe("user-approval");
    expect(strict.overrides?.fileEdits?.status).toBe("user-approval");
  });
});

describe("Coding workspaces DB + API routes", () => {
  it("enforces session (401) and owner-only (403) guards on /api/code and /api/code/workspaces", async () => {
    const codeRoute = await import("@/app/api/code/route");
    const wsRoute = await import("@/app/api/code/workspaces/route");

    mockSession = false;
    expect((await codeRoute.GET()).status).toBe(401);
    expect((await wsRoute.GET(new Request("http://localhost/api/code/workspaces"))).status).toBe(401);

    mockSession = true;
    mockOwner = false;
    expect((await codeRoute.GET()).status).toBe(403);
    expect(
      (
        await wsRoute.POST(
          new Request("http://localhost/api/code/workspaces", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name: "Demo" }),
          }),
        )
      ).status,
    ).toBe(403);
  });

  it("supports full workspace CRUD and message history persistence", async () => {
    const wsRoute = await import("@/app/api/code/workspaces/route");
    const actionsRoute = await import("@/app/api/code/workspaces/[id]/actions/route");
    const { appendWorkspaceMessage } = await import("@/lib/coding-agent");

    // Create
    const createRes = await wsRoute.POST(
      new Request("http://localhost/api/code/workspaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "SaaS Tracker", runtime: "node24", previewPort: 3000 }),
      }),
    );
    expect(createRes.status).toBe(201);
    const { workspace } = (await createRes.json()) as { workspace: { id: number; name: string } };
    expect(workspace.name).toBe("SaaS Tracker");

    // Append message & read detail
    await appendWorkspaceMessage({ workspaceId: workspace.id, role: "user", content: "Build dashboard" });
    const detailRes = await wsRoute.GET(
      new Request(`http://localhost/api/code/workspaces?id=${workspace.id}`),
    );
    expect(detailRes.status).toBe(200);
    const detail = (await detailRes.json()) as { messages: Array<{ content: string }> };
    expect(detail.messages).toHaveLength(1);
    expect(detail.messages[0].content).toBe("Build dashboard");

    // Patch
    const patchRes = await wsRoute.PATCH(
      new Request("http://localhost/api/code/workspaces", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: workspace.id, name: "SaaS Tracker v2", approvalMode: "strict" }),
      }),
    );
    expect(patchRes.status).toBe(200);
    const patched = (await patchRes.json()) as { workspace: { name: string; approvalMode: string } };
    expect(patched.workspace.name).toBe("SaaS Tracker v2");
    expect(patched.workspace.approvalMode).toBe("strict");

    // Clear action
    const clearRes = await actionsRoute.POST(
      new Request(`http://localhost/api/code/workspaces/${workspace.id}/actions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "clear" }),
      }),
      { params: Promise.resolve({ id: String(workspace.id) }) },
    );
    expect(clearRes.status).toBe(200);

    // Delete
    const delRes = await wsRoute.DELETE(
      new Request(`http://localhost/api/code/workspaces?id=${workspace.id}`, { method: "DELETE" }),
    );
    expect(delRes.status).toBe(200);
  });

  it("parses #/code view in /os navigation", async () => {
    const { parseView } = await import("@/components/os/hooks/useOsView");
    expect(parseView("#/code")).toBe("code");
  });
});
