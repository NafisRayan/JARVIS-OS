import { randomBytes } from "node:crypto";
import { desc, eq } from "drizzle-orm";
import type { BuiltinToolApprovalPolicy, HarnessAgentNonDurableCheckpoint } from "@ai-sdk/harness/agent";
import type { HarnessV2Reasoning } from "@ai-sdk/harness";
import type { PiHarnessSettings } from "@ai-sdk/harness-pi";
import type { Sandbox } from "@vercel/sandbox";
import { db } from "@/db";
import { codingMessages, codingWorkspaces } from "@/db/schema";
import { getActiveProvider, isProviderConfigured, PROVIDER_NOT_CONFIGURED, type Provider } from "@/lib/providers";
import { logUsage } from "@/lib/usage";

export type CodingApprovalMode = "safe" | "auto" | "strict";
export type CodingRuntime = "node24" | "node22" | "python3.13";
export type CodingThinkingLevel = "low" | "medium" | "high";

export type CodingWorkspace = typeof codingWorkspaces.$inferSelect;
export type CodingMessage = typeof codingMessages.$inferSelect;

/** A gated tool call waiting for a user decision while a strict-mode turn is
 * suspended. Persisted on the workspace so the decision survives a reload. */
export type CodingPendingApproval = {
  approvalId: string;
  toolCallId: string;
  name: string;
  input: unknown;
};

export type CodingStreamEvent =
  | { type: "status"; status: string; sandboxId?: string; previewUrl?: string | null }
  | { type: "text-delta"; delta: string }
  | { type: "reasoning-delta"; delta: string }
  | { type: "tool-call"; id: string; name: string; input: unknown }
  | { type: "tool-result"; id: string; name: string; output: unknown; isError?: boolean }
  | { type: "terminal"; command: string; output: string; exitCode?: number; isError?: boolean }
  | { type: "file-change"; path: string; action: "write" | "edit" | "delete" }
  | { type: "approval-request"; id: string; toolCallId: string; name: string; input: unknown }
  | { type: "preview"; url: string; port: number }
  | {
      type: "done";
      text: string;
      workspaceId: number;
      sandboxId?: string;
      previewUrl?: string | null;
      /** Set when the turn suspended on user-approval gates. */
      pendingApproval?: CodingPendingApproval[];
    }
  | { type: "error"; message: string };

const CODING_SYSTEM_INSTRUCTIONS = [
  "You are JARVIS Code, an autonomous senior software engineer operating inside an isolated Linux sandbox.",
  "Always inspect existing project files before modifying them.",
  "Make clean, minimal, production-grade changes.",
  "Install dependencies, run typechecks/tests, and fix errors before finishing.",
  "When building web apps, start or verify the dev server on the workspace preview port when requested.",
  "Summarize the files you created or changed and any commands you ran.",
].join("\n");

const DEFAULT_PREVIEW_PORTS = [3000, 5173, 8000, 8080];
const SANDBOX_TIMEOUT_MS = 15 * 60 * 1000; // 15 min per active turn window

/**
 * True when Vercel Sandbox credentials are present (either automatic Vercel OIDC
 * token in production/preview deployments or explicit token + team + project IDs).
 */
export function isSandboxConfigured(
  env: Record<string, string | undefined> = process.env,
  headers?: Headers,
): boolean {
  if (env.VERCEL_OIDC_TOKEN?.trim()) return true;
  if (headers?.get("x-vercel-oidc-token")?.trim()) return true;
  return Boolean(env.VERCEL_TOKEN?.trim() && env.VERCEL_TEAM_ID?.trim() && env.VERCEL_PROJECT_ID?.trim());
}

export const SANDBOX_NOT_CONFIGURED =
  "Vercel Sandbox is not configured. Deploy on Vercel (automatic OIDC) or set VERCEL_TOKEN, VERCEL_TEAM_ID, and VERCEL_PROJECT_ID.";

/**
 * Normalize user message parts so all text parts precede any image parts,
 * satisfying Pi's multimodal message ordering requirement.
 */
export function normalizeUserPartsForPi<T extends { type: string }>(parts: readonly T[]): T[] {
  const textParts: T[] = [];
  const otherParts: T[] = [];
  for (const part of parts) {
    if (part.type === "text") textParts.push(part);
    else otherParts.push(part);
  }
  return [...textParts, ...otherParts];
}

/**
 * Map a JARVIS Provider profile into Pi's explicit provider config + isolated
 * HarnessAgent auth map (never reads ambient process.env).
 */
export function buildPiProviderConfig(provider: Provider): {
  providerId: string;
  modelId: string;
  providers: NonNullable<PiHarnessSettings["providers"]>;
  env: Record<string, string>;
} {
  const providerId = "jarvis";
  const baseUrl = provider.baseUrl.replace(/\/+$/, "");
  const api = /anthropic\.com/i.test(baseUrl) ? "anthropic-messages" : "openai-completions";
  const envKey = "JARVIS_CODING_API_KEY";

  return {
    providerId,
    modelId: `${providerId}/${provider.model}`,
    providers: {
      [providerId]: {
        name: provider.name || "JARVIS Provider",
        baseUrl,
        apiKey: `$${envKey}`,
        api,
        authHeader: api === "openai-completions",
        models: [
          {
            id: provider.model,
            name: provider.model,
            reasoning: provider.reasoningCapable,
            input: provider.visionCapable ? ["text", "image"] : ["text"],
            cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
            contextWindow: Math.max(8192, provider.contextWindow || 128_000),
            maxTokens: 16_384,
          },
        ],
      },
    },
    env: {
      [envKey]: provider.apiKey || "ollama",
    },
  };
}

/**
 * Translate JARVIS's 3-tier approval mode into HarnessV2's granular
 * BuiltinToolApprovalPolicy.
 */
export function buildApprovalPolicy(mode: CodingApprovalMode): BuiltinToolApprovalPolicy {
  if (mode === "auto") {
    return { status: "not-applicable" };
  }
  if (mode === "strict") {
    return {
      status: "approved",
      overrides: {
        bashCommands: { status: "user-approval" },
        fileEdits: { status: "user-approval" },
      },
    };
  }
  // "safe": allow reads, edits, and routine dev commands; deny destructive shell commands
  return {
    status: "approved",
    overrides: {
      bashCommands: {
        status: "approved",
        rules: [
          { prefix: ["rm", ["-rf", "-fr"]], status: "denied" },
          { prefix: ["sudo"], status: "denied" },
          { prefix: ["mkfs"], status: "denied" },
          { prefix: ["dd"], status: "denied" },
          { prefix: ["shutdown"], status: "denied" },
          { prefix: ["reboot"], status: "denied" },
          { prefix: ["git", "push", ["--force", "-f"]], status: "denied" },
        ],
      },
    },
  };
}

function slugSandboxName(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 28) || "workspace";
  return `jarvis-${base}-${randomBytes(3).toString("hex")}`;
}

function sanitizeRelativePath(relPath: string): string {
  const cleaned = relPath.replace(/\\/g, "/").replace(/^\/+/, "");
  if (!cleaned || cleaned.includes("..") || cleaned.includes("\0")) {
    throw new Error("Invalid file path");
  }
  return cleaned;
}

// ---------------------------------------------------------------------------
// Workspace DB CRUD
// ---------------------------------------------------------------------------

export async function listWorkspaces(): Promise<CodingWorkspace[]> {
  return db.select().from(codingWorkspaces).orderBy(desc(codingWorkspaces.updatedAt));
}

export async function getWorkspace(id: number): Promise<CodingWorkspace | null> {
  const rows = await db.select().from(codingWorkspaces).where(eq(codingWorkspaces.id, id));
  return rows[0] ?? null;
}

export async function createWorkspace(input: {
  name: string;
  runtime?: CodingRuntime;
  approvalMode?: CodingApprovalMode;
  previewPort?: number;
}): Promise<CodingWorkspace> {
  const name = input.name.trim().slice(0, 80) || "Untitled Workspace";
  const sandboxName = slugSandboxName(name);
  const [row] = await db
    .insert(codingWorkspaces)
    .values({
      name,
      sandboxName,
      runtime: input.runtime ?? "node24",
      approvalMode: input.approvalMode ?? "safe",
      previewPort: input.previewPort ?? 3000,
      status: "idle",
      updatedAt: new Date(),
    })
    .returning();
  return row;
}

export async function updateWorkspace(
  id: number,
  patch: Partial<
    Pick<
      CodingWorkspace,
      "name" | "approvalMode" | "previewPort" | "previewUrl" | "sandboxId" | "snapshotId" | "status" | "sessionId" | "checkpoint" | "pendingApproval" | "lastError"
    >
  >,
): Promise<CodingWorkspace | null> {
  const [row] = await db
    .update(codingWorkspaces)
    .set({ ...patch, updatedAt: new Date() })
    .where(eq(codingWorkspaces.id, id))
    .returning();
  return row ?? null;
}

export async function deleteWorkspace(id: number): Promise<boolean> {
  const existing = await getWorkspace(id);
  if (!existing) return false;
  if (existing.sandboxId && isSandboxConfigured()) {
    try {
      const { Sandbox } = await import("@vercel/sandbox");
      const sb = await Sandbox.get({ name: existing.sandboxName });
      await sb.stop();
    } catch {
      // Best-effort cleanup; proceed with DB deletion.
    }
  }
  const deleted = await db
    .delete(codingWorkspaces)
    .where(eq(codingWorkspaces.id, id))
    .returning({ id: codingWorkspaces.id });
  return deleted.length > 0;
}

export async function listWorkspaceMessages(workspaceId: number, limit = 100): Promise<CodingMessage[]> {
  // Newest window, returned oldest-first for rendering order. An asc+limit
  // would pin the first 100 rows forever and hide recent turns in long
  // sessions.
  const rows = await db
    .select()
    .from(codingMessages)
    .where(eq(codingMessages.workspaceId, workspaceId))
    .orderBy(desc(codingMessages.createdAt))
    .limit(limit);
  return rows.reverse();
}

export async function appendWorkspaceMessage(input: {
  workspaceId: number;
  role: "user" | "assistant" | "system";
  content: string;
  events?: unknown;
}): Promise<CodingMessage> {
  const [row] = await db
    .insert(codingMessages)
    .values({
      workspaceId: input.workspaceId,
      role: input.role,
      content: input.content,
      events: input.events ?? null,
    })
    .returning();
  await db.update(codingWorkspaces).set({ updatedAt: new Date() }).where(eq(codingWorkspaces.id, input.workspaceId));
  return row;
}

export async function clearWorkspaceMessages(workspaceId: number): Promise<void> {
  await db.delete(codingMessages).where(eq(codingMessages.workspaceId, workspaceId));
  await updateWorkspace(workspaceId, { sessionId: null, checkpoint: null, lastError: null });
}

// ---------------------------------------------------------------------------
// Vercel Sandbox Lifecycle & Inspection Helpers
// ---------------------------------------------------------------------------

function sandboxCredentials(): { token: string; teamId: string; projectId: string } | undefined {
  if (process.env.VERCEL_OIDC_TOKEN?.trim()) return undefined;
  const token = process.env.VERCEL_TOKEN?.trim();
  const teamId = process.env.VERCEL_TEAM_ID?.trim();
  const projectId = process.env.VERCEL_PROJECT_ID?.trim();
  if (token && teamId && projectId) return { token, teamId, projectId };
  return undefined;
}

export async function openWorkspaceSandbox(workspace: CodingWorkspace): Promise<Sandbox> {
  if (!isSandboxConfigured()) {
    throw new Error(SANDBOX_NOT_CONFIGURED);
  }
  const creds = sandboxCredentials();
  const ports = Array.from(new Set([workspace.previewPort, ...DEFAULT_PREVIEW_PORTS]));

  const { Sandbox } = await import("@vercel/sandbox");
  // Prefer resuming existing persistent named sandbox via getOrCreate
  const sandbox = await Sandbox.getOrCreate({
    ...(creds ?? {}),
    name: workspace.sandboxName,
    runtime: workspace.runtime,
    ports,
    persistent: true,
    timeout: SANDBOX_TIMEOUT_MS,
  });

  let previewUrl: string | null = workspace.previewUrl;
  try {
    previewUrl = sandbox.domain(workspace.previewPort);
  } catch {
    // Port may not be mapped yet; leave null.
  }

  await updateWorkspace(workspace.id, {
    sandboxId: sandbox.name,
    status: "running",
    previewUrl,
    lastError: null,
  });

  return sandbox;
}

export async function stopWorkspaceSandbox(workspace: CodingWorkspace): Promise<{ snapshotId: string | null }> {
  if (!isSandboxConfigured() || !workspace.sandboxId) {
    await updateWorkspace(workspace.id, { status: "stopped" });
    return { snapshotId: workspace.snapshotId };
  }
  const creds = sandboxCredentials();
  const { Sandbox } = await import("@vercel/sandbox");
  const sandbox = await Sandbox.get({ ...(creds ?? {}), name: workspace.sandboxName });
  const stopped = await sandbox.stop();
  const snapshotId = stopped.snapshot?.id ?? workspace.snapshotId ?? null;
  await updateWorkspace(workspace.id, { status: "stopped", snapshotId });
  return { snapshotId };
}

export async function listWorkspaceFiles(workspace: CodingWorkspace): Promise<string[]> {
  const sandbox = await openWorkspaceSandbox(workspace);
  const res = await sandbox.runCommand({
    cmd: "bash",
    args: [
      "-lc",
      "find . -maxdepth 4 -not -path '*/node_modules*' -not -path '*/.git*' -not -path '*/.next*' -not -path '.' | sed 's|^\\./||' | sort | head -n 300",
    ],
  });
  const out = await res.stdout();
  return out
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

export async function readWorkspaceFile(workspace: CodingWorkspace, relPath: string): Promise<{ path: string; content: string }> {
  const clean = sanitizeRelativePath(relPath);
  const sandbox = await openWorkspaceSandbox(workspace);
  const buf = await sandbox.readFileToBuffer({ path: clean });
  if (!buf) throw new Error(`File not found: ${clean}`);
  const text = buf.subarray(0, 128 * 1024).toString("utf8");
  return { path: clean, content: text };
}

export async function getWorkspaceDiff(workspace: CodingWorkspace): Promise<{ diff: string; status: string }> {
  const sandbox = await openWorkspaceSandbox(workspace);
  const cmd = await sandbox.runCommand({
    cmd: "bash",
    args: [
      "-lc",
      "if [ -d .git ]; then git status --short; echo '---DIFF---'; git diff --no-color | head -c 65536; else echo 'Not a git repository yet.'; fi",
    ],
  });
  const out = await cmd.stdout();
  const [statusPart, diffPart] = out.split("---DIFF---");
  return {
    status: (statusPart ?? "").trim(),
    diff: (diffPart ?? "").trim(),
  };
}

export async function runWorkspaceCommand(
  workspace: CodingWorkspace,
  command: string,
): Promise<{ stdout: string; stderr: string; exitCode: number }> {
  const trimmed = command.trim();
  if (!trimmed || trimmed.length > 4000) throw new Error("Command is empty or too long.");
  const sandbox = await openWorkspaceSandbox(workspace);
  const res = await sandbox.runCommand({
    cmd: "bash",
    args: ["-lc", trimmed],
  });
  const [stdout, stderr] = await Promise.all([res.stdout(), res.stderr()]);
  return {
    stdout: stdout.slice(0, 64 * 1024),
    stderr: stderr.slice(0, 32 * 1024),
    exitCode: res.exitCode,
  };
}

export async function getWorkspacePreview(workspace: CodingWorkspace, port?: number): Promise<{ url: string; port: number }> {
  const targetPort = port ?? workspace.previewPort;
  const sandbox = await openWorkspaceSandbox(workspace);
  const url = sandbox.domain(targetPort);
  await updateWorkspace(workspace.id, { previewPort: targetPort, previewUrl: url });
  return { url, port: targetPort };
}

/**
 * Lightweight one-shot sandboxed JavaScript execution for the chat `run_code`
 * tool when Vercel Sandbox is configured. Falls back cleanly if unconfigured.
 */
export async function runSandboxedCode(code: string): Promise<{ output?: string; error?: string; sandboxed: boolean }> {
  if (!isSandboxConfigured()) {
    return { sandboxed: false };
  }
  const creds = sandboxCredentials();
  const { Sandbox } = await import("@vercel/sandbox");
  const sandbox = await Sandbox.create({
    ...(creds ?? {}),
    runtime: "node24",
    timeout: 60_000,
    networkPolicy: "deny-all",
  });
  try {
    const res = await sandbox.runCommand({
      cmd: "node",
      args: ["--input-type=module", "-e", code],
    });
    const [stdout, stderr] = await Promise.all([res.stdout(), res.stderr()]);
    if (res.exitCode !== 0) {
      return {
        sandboxed: true,
        error: (stderr || stdout || `Exited with code ${res.exitCode}`).slice(0, 2000),
      };
    }
    return {
      sandboxed: true,
      output: stdout.trim().slice(0, 16_000) || "(no output)",
    };
  } finally {
    await sandbox.stop().catch(() => {});
  }
}

// ---------------------------------------------------------------------------
// Pi HarnessAgent Streaming Turn
// ---------------------------------------------------------------------------

function extractToolText(output: unknown): string {
  if (typeof output === "string") return output;
  if (output && typeof output === "object") {
    const obj = output as { content?: Array<{ type?: string; text?: string }> };
    if (Array.isArray(obj.content)) {
      return obj.content
        .filter((c) => c?.type === "text" && typeof c.text === "string")
        .map((c) => c.text)
        .join("\n");
    }
    try {
      return JSON.stringify(output, null, 2);
    } catch {
      return String(output);
    }
  }
  return "";
}

/** Parameters for one drive of a coding-agent turn. A drive either submits a
 * new prompt, or (approval resume) records a decision on calls suspended by
 * strict-mode `user-approval` gates and retries them. */
type TurnDrive = {
  workspaceId: number;
  prompt?: string;
  approval?: { approvalId: string; approved: boolean };
  approvalMode?: CodingApprovalMode;
  thinkingLevel?: CodingThinkingLevel;
  autoStop?: boolean;
  abortSignal?: AbortSignal;
};

export async function* streamCodingTurn(
  options: TurnDrive & { prompt: string },
): AsyncGenerator<CodingStreamEvent> {
  yield* runTurnDrive(options);
}

/** Resumes a turn suspended on user-approval gates (strict mode): records the
 * user's decision via sendToolApprovalResponses, then a prompt-less drive
 * retries the suspended calls and streams the remainder of the turn. Calls
 * still awaiting decisions re-emit approval-request events. */
export async function* streamApprovalTurn(
  options: TurnDrive & { approval: { approvalId: string; approved: boolean } },
): AsyncGenerator<CodingStreamEvent> {
  yield* runTurnDrive(options);
}

async function* runTurnDrive(options: TurnDrive): AsyncGenerator<CodingStreamEvent> {
  const startedAt = Date.now();
  const workspace = await getWorkspace(options.workspaceId);
  if (!workspace) {
    yield { type: "error", message: "Workspace not found." };
    return;
  }

  const resume = Boolean(options.approval);
  if (!resume && (workspace.status === "running" || workspace.status === "waiting-approval")) {
    yield { type: "error", message: "A turn is already active in this workspace. Wait for it to finish or stop the sandbox first." };
    return;
  }
  if (resume && workspace.status !== "waiting-approval") {
    yield { type: "error", message: "No approval is pending for this workspace." };
    return;
  }

  const provider = await getActiveProvider();
  if (!isProviderConfigured(provider)) {
    yield { type: "error", message: PROVIDER_NOT_CONFIGURED };
    return;
  }

  if (!isSandboxConfigured()) {
    yield { type: "error", message: SANDBOX_NOT_CONFIGURED };
    return;
  }

  const approvalMode = options.approvalMode ?? (workspace.approvalMode as CodingApprovalMode);
  const thinkingLevel: HarnessV2Reasoning = options.thinkingLevel ?? "medium";

  if (options.prompt) {
    await appendWorkspaceMessage({
      workspaceId: workspace.id,
      role: "user",
      content: options.prompt,
    });
  }

  yield { type: "status", status: "Starting Vercel Sandbox..." };

  let sandbox: Sandbox;
  try {
    sandbox = await openWorkspaceSandbox(workspace);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to open sandbox.";
    await updateWorkspace(workspace.id, { status: "error", lastError: message });
    yield { type: "error", message };
    return;
  }

  let previewUrl: string | null = workspace.previewUrl;
  try {
    previewUrl = sandbox.domain(workspace.previewPort);
  } catch {
    // ignore
  }

  yield {
    type: "status",
    status: "Sandbox ready. Running Pi agent...",
    sandboxId: sandbox.name,
    previewUrl,
  };

  const [{ HarnessAgent }, { createPi }, { createVercelNetworkSandboxSessionFromNativeSandbox }] =
    await Promise.all([
      import("@ai-sdk/harness/agent"),
      import("@ai-sdk/harness-pi"),
      import("@ai-sdk/sandbox-vercel"),
    ]);

  const piProvider = buildPiProviderConfig(provider);
  const agent = new HarnessAgent({
    harness: createPi({ providers: piProvider.providers }),
    model: piProvider.modelId,
    reasoning: thinkingLevel,
    instructions: `${CODING_SYSTEM_INSTRUCTIONS}\nWorkspace preview port: ${workspace.previewPort}.`,
    auth: {
      mode: "direct",
      provider: piProvider.providerId,
      env: piProvider.env,
    },
    builtinToolApprovalPolicy: buildApprovalPolicy(approvalMode),
  });

  const sandboxSession = createVercelNetworkSandboxSessionFromNativeSandbox(sandbox);
  const priorCheckpoint =
    workspace.checkpoint &&
    typeof workspace.checkpoint === "object" &&
    "runId" in workspace.checkpoint &&
    "data" in workspace.checkpoint
      ? (workspace.checkpoint as HarnessAgentNonDurableCheckpoint)
      : undefined;

  const session = await agent.createSession({
    sessionId: workspace.sessionId ?? undefined,
    sandboxSession,
    resumeFrom: priorCheckpoint,
    abortSignal: options.abortSignal,
  });

  if (options.approval) {
    await agent.sendToolApprovalResponses({
      session,
      responses: [
        {
          approvalId: options.approval.approvalId,
          approved: options.approval.approved,
          reason: options.approval.approved ? undefined : "Denied by the user.",
        },
      ],
    });
  }

  let fullText = "";
  const recordedEvents: CodingStreamEvent[] = [];
  const toolInputs = new Map<string, { name: string; input: unknown }>();
  const pendingApprovals = new Map<string, CodingPendingApproval>();

  try {
    let streamResult;
    if (options.prompt) {
      streamResult = await agent.stream({
        session,
        prompt: options.prompt,
        abortSignal: options.abortSignal,
      });
    } else {
      // Approval resume: a prompt-less drive retries the suspended calls.
      const drive = agent.drive({ session });
      streamResult = await agent.readStream({
        session,
        start: { type: "local-drive", drive },
        end: { type: "local-drive", drive },
        abortSignal: options.abortSignal,
      });
    }

    for await (const part of streamResult.fullStream) {
      if (part.type === "text-delta") {
        fullText += part.text;
        yield { type: "text-delta", delta: part.text };
      } else if (part.type === "reasoning-delta") {
        yield { type: "reasoning-delta", delta: part.text };
      } else if (part.type === "tool-call") {
        toolInputs.set(part.toolCallId, { name: part.toolName, input: part.input });
        const ev: CodingStreamEvent = {
          type: "tool-call",
          id: part.toolCallId,
          name: part.toolName,
          input: part.input,
        };
        recordedEvents.push(ev);
        yield ev;

        if ((part.toolName === "write" || part.toolName === "edit") && part.input && typeof part.input === "object") {
          const path = (part.input as { path?: string }).path;
          if (path) {
            const fEv: CodingStreamEvent = {
              type: "file-change",
              path,
              action: part.toolName === "write" ? "write" : "edit",
            };
            recordedEvents.push(fEv);
            yield fEv;
          }
        }
      } else if (part.type === "tool-result") {
        const meta = toolInputs.get(part.toolCallId);
        pendingApprovals.delete(part.toolCallId);
        const textOut = extractToolText(part.output);
        const isError =
          Boolean(part.output && typeof part.output === "object" && (part.output as { isError?: boolean }).isError);

        const ev: CodingStreamEvent = {
          type: "tool-result",
          id: part.toolCallId,
          name: part.toolName,
          output: textOut.slice(0, 12_000),
          isError,
        };
        recordedEvents.push(ev);
        yield ev;

        if (part.toolName === "bash") {
          const cmdText =
            meta?.input && typeof meta.input === "object" && "command" in meta.input
              ? String((meta.input as { command: unknown }).command)
              : "bash";
          const tEv: CodingStreamEvent = {
            type: "terminal",
            command: cmdText,
            output: textOut.slice(0, 16_000),
            isError,
          };
          recordedEvents.push(tEv);
          yield tEv;
        }
      } else if (part.type === "tool-approval-request") {
        const pending: CodingPendingApproval = {
          approvalId: part.approvalId,
          toolCallId: part.toolCall.toolCallId,
          name: part.toolCall.toolName,
          input: part.toolCall.input ?? null,
        };
        pendingApprovals.set(part.approvalId, pending);
        const aEv: CodingStreamEvent = {
          type: "approval-request",
          id: part.approvalId,
          toolCallId: pending.toolCallId,
          name: pending.name,
          input: pending.input,
        };
        recordedEvents.push(aEv);
        yield aEv;
      } else if (part.type === "error") {
        const msg = part.error instanceof Error ? part.error.message : String(part.error);
        const eEv: CodingStreamEvent = { type: "error", message: msg };
        recordedEvents.push(eEv);
        yield eEv;
      }
    }

    const usage = await Promise.resolve(streamResult.usage).catch(() => null);
    if (usage) {
      await logUsage({
        route: "/api/code",
        model: provider.model,
        promptTokens: usage.inputTokens ?? 0,
        completionTokens: usage.outputTokens ?? 0,
        durationMs: Date.now() - startedAt,
      }).catch(() => {});
    }

    let checkpoint: HarnessAgentNonDurableCheckpoint | undefined;
    if ("exportCheckpoint" in session && typeof session.exportCheckpoint === "function") {
      checkpoint = await session.exportCheckpoint().catch(() => undefined);
    }

    if (pendingApprovals.size) {
      // Suspended on user-approval gates (strict mode): the turn is not over.
      // No "Completed." transcript row and no running status — the workspace
      // parks in waiting-approval with the pending cards persisted so the UI
      // (and a reload) can render the decision buttons.
      const pending = [...pendingApprovals.values()];
      await updateWorkspace(workspace.id, {
        sessionId: session.sessionId,
        checkpoint: checkpoint ?? workspace.checkpoint,
        approvalMode,
        previewUrl,
        status: "waiting-approval",
        lastError: null,
        pendingApproval: pending,
      });
      if (previewUrl) {
        yield { type: "preview", url: previewUrl, port: workspace.previewPort };
      }
      yield {
        type: "done",
        text: fullText.trim(),
        workspaceId: workspace.id,
        sandboxId: sandbox.name,
        previewUrl,
        pendingApproval: pending,
      };
      return;
    }

    await updateWorkspace(workspace.id, {
      sessionId: session.sessionId,
      checkpoint: checkpoint ?? workspace.checkpoint,
      approvalMode,
      previewUrl,
      status: options.autoStop ? "stopped" : "running",
      lastError: null,
      pendingApproval: null,
    });

    await appendWorkspaceMessage({
      workspaceId: workspace.id,
      role: "assistant",
      content: fullText.trim() || "Completed.",
      events: recordedEvents.slice(0, 80),
    });

    if (previewUrl) {
      yield { type: "preview", url: previewUrl, port: workspace.previewPort };
    }
    yield {
      type: "done",
      text: fullText.trim(),
      workspaceId: workspace.id,
      sandboxId: sandbox.name,
      previewUrl,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Coding agent failed.";
    await updateWorkspace(workspace.id, { status: "error", lastError: message, pendingApproval: null });
    yield { type: "error", message };
  } finally {
    if (options.autoStop) {
      await stopWorkspaceSandbox(workspace).catch(() => {});
    }
  }
}
