import { randomBytes } from "node:crypto";
import { promises as fs } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { desc, eq } from "drizzle-orm";
import { LocalHostSandboxSession } from "./host-sandbox";
import type { Experimental_SandboxSession } from "@ai-sdk/provider-utils";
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
export type CodingRuntimeMode = "sandbox" | "host";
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
  authProvider: "anthropic" | "openai";
  providers: NonNullable<PiHarnessSettings["providers"]>;
  env: Record<string, string>;
} {
  const providerId = "jarvis";
  const baseUrl = provider.baseUrl.replace(/\/+$/, "");
  const api = /anthropic\.com/i.test(baseUrl) ? "anthropic-messages" : "openai-completions";
  const envKey = "JARVIS_CODING_API_KEY";
  // HarnessAgent auth.provider must be a builtin credential family
  // (anthropic, openai, …) — the custom model provider id is rejected there.
  // The gateway baseUrl and key still come from the custom provider config;
  // this only selects which credential decoder resolves the key.
  const authProvider = api === "anthropic-messages" ? "anthropic" : "openai";
  const authEnvKey = api === "anthropic-messages" ? "ANTHROPIC_API_KEY" : "OPENAI_API_KEY";

  return {
    providerId,
    authProvider,
    modelId: `${providerId}/${provider.model}`,
    providers: {
      [providerId]: {
        name: provider.name || "JARVIS Provider",
        baseUrl,
        // Inline the key: the auth env map gates credential resolution, but
        // provider-config `$VAR` refs expand from process.env, which never
        // sees that map — the literal is the reliable path.
        apiKey: provider.apiKey || "ollama",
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
      [authEnvKey]: provider.apiKey || "ollama",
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
  runtimeMode?: CodingRuntimeMode;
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
      runtimeMode: input.runtimeMode ?? "sandbox",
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
      "name" | "approvalMode" | "previewPort" | "previewUrl" | "runtimeMode" | "sandboxId" | "snapshotId" | "status" | "sessionId" | "checkpoint" | "pendingApproval" | "lastError"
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
  if (isHostWorkspace(existing)) {
    // Best-effort removal of the host workspace directory.
    await fs.rm(await hostWorkspaceDir(existing), { recursive: true, force: true }).catch(() => {});
  }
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

/** The execution substrate behind one workspace: a Vercel Sandbox VM session
 * or a LocalHostSandboxSession on the machine hosting the app. */
export type WorkspaceExecution = {
  kind: "sandbox" | "host";
  session: Experimental_SandboxSession;
  sandboxName: string | undefined;
  previewUrl: string | null;
};

/** True when this workspace executes on the machine hosting the app instead
 * of a Vercel Sandbox VM. */
export function isHostWorkspace(workspace: CodingWorkspace): boolean {
  return workspace.runtimeMode === "host";
}

/** Root directory for host-mode workspace files. Overridable for VPS layouts
 * that keep projects outside the app tree. */
export function hostWorkspacesRoot(): string {
  return process.env.CODING_HOST_WORKSPACES_DIR || path.join(process.cwd(), ".coding-workspaces");
}

/** Deterministic per-workspace directory on the host; created on first use.
 * Keyed by id alone — slugSandboxName embeds random bytes, so a name-derived
 * path would change between calls and scatter one workspace across dirs. */
export async function hostWorkspaceDir(workspace: CodingWorkspace): Promise<string> {
  const dir = path.join(hostWorkspacesRoot(), `ws-${workspace.id}`);
  try {
    await fs.mkdir(dir, { recursive: true });
    return dir;
  } catch (err) {
    // Read-only or uncreatable default (serverless /var/task, restricted VPS
    // user, missing parent on a hardened host): fall back to the OS temp dir
    // so host mode still runs instead of surfacing a raw mkdir error.
    const fallbackRoot = path.join(tmpdir(), "jarvis-coding-workspaces");
    const fallback = path.join(fallbackRoot, `ws-${workspace.id}`);
    await fs.mkdir(fallback, { recursive: true });
    if (!warnedHostRootFallback) {
      warnedHostRootFallback = true;
      console.warn(
        `[coding-agent] workspace root ${hostWorkspacesRoot()} is not writable (${
          err instanceof Error ? err.message : String(err)
        }); using ${fallbackRoot}. Set CODING_HOST_WORKSPACES_DIR to control this.`,
      );
    }
    return fallback;
  }
}

let warnedHostRootFallback = false;

/** Opens the execution substrate for a turn: a Vercel Sandbox VM in sandbox
 * mode, or the LocalHostSandboxSession (fs + child_process on this machine)
 * in host mode. Pi's builtin tools run against either transparently. */
export async function openWorkspaceExecution(workspace: CodingWorkspace): Promise<WorkspaceExecution> {
  if (isHostWorkspace(workspace)) {
    const session = new LocalHostSandboxSession(await hostWorkspaceDir(workspace), `ws-${workspace.id}`);
    await session.ensureRoot();
    return {
      kind: "host",
      session,
      sandboxName: undefined,
      previewUrl: `http://localhost:${workspace.previewPort}`,
    };
  }
  const sandbox = await openWorkspaceSandbox(workspace);
  const { createVercelNetworkSandboxSessionFromNativeSandbox } = await import("@ai-sdk/sandbox-vercel");
  let previewUrl: string | null = null;
  try {
    previewUrl = sandbox.domain(workspace.previewPort);
  } catch {
    // Port may not be mapped yet; leave null.
  }
  return {
    kind: "sandbox",
    session: createVercelNetworkSandboxSessionFromNativeSandbox(sandbox),
    sandboxName: sandbox.name,
    previewUrl,
  };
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
  if (isHostWorkspace(workspace) || !isSandboxConfigured() || !workspace.sandboxId) {
    // Host mode has no VM to stop; the workspace simply parks.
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

const SKIP_HOST_DIRS: Record<string, true> = { node_modules: true, ".git": true, ".next": true };

/** Recursively lists host workspace files (depth ≤ 4, skipping dependency and
 * build directories) — the portable replacement for the sandbox find command,
 * which does not exist on Windows hosts without bash. */
async function listHostWorkspaceFiles(root: string): Promise<string[]> {
  const out: string[] = [];
  const walk = async (rel: string, depth: number): Promise<void> => {
    if (depth > 4 || out.length >= 300) return;
    let entries;
    try {
      entries = await fs.readdir(path.join(root, rel), { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (out.length >= 300) return;
      const childRel = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (SKIP_HOST_DIRS[entry.name]) continue;
        out.push(`${childRel}/`);
        await walk(childRel, depth + 1);
      } else {
        out.push(childRel);
      }
    }
  };
  await walk("", 1);
  return out.sort().slice(0, 300);
}

export async function listWorkspaceFiles(workspace: CodingWorkspace): Promise<string[]> {
  if (isHostWorkspace(workspace)) {
    return listHostWorkspaceFiles(await hostWorkspaceDir(workspace));
  }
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
  if (isHostWorkspace(workspace)) {
    const session = new LocalHostSandboxSession(await hostWorkspaceDir(workspace), `ws-${workspace.id}`);
    const text = await session.readTextFile({ path: clean, encoding: "utf-8" });
    if (text === null) throw new Error(`File not found: ${clean}`);
    return { path: clean, content: text.slice(0, 128 * 1024) };
  }
  const sandbox = await openWorkspaceSandbox(workspace);
  const buf = await sandbox.readFileToBuffer({ path: clean });
  if (!buf) throw new Error(`File not found: ${clean}`);
  const text = buf.subarray(0, 128 * 1024).toString("utf8");
  return { path: clean, content: text };
}

export async function getWorkspaceDiff(workspace: CodingWorkspace): Promise<{ diff: string; status: string }> {
  if (isHostWorkspace(workspace)) {
    const session = new LocalHostSandboxSession(await hostWorkspaceDir(workspace), `ws-${workspace.id}`);
    const res = await session.run({
      command:
        "if [ -d .git ]; then git status --short; echo '---DIFF---'; git diff --no-color | head -c 65536; else echo 'Not a git repository yet.'; fi",
    });
    const [statusPart, diffPart] = res.stdout.split("---DIFF---");
    return { status: (statusPart ?? "").trim(), diff: (diffPart ?? "").trim() };
  }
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
  if (isHostWorkspace(workspace)) {
    const session = new LocalHostSandboxSession(await hostWorkspaceDir(workspace), `ws-${workspace.id}`);
    const res = await session.run({ command: trimmed });
    return {
      stdout: res.stdout.slice(0, 64 * 1024),
      stderr: res.stderr.slice(0, 32 * 1024),
      exitCode: res.exitCode,
    };
  }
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
  if (isHostWorkspace(workspace)) {
    // Host mode serves previews from the app machine itself.
    const url = `http://localhost:${targetPort}`;
    await updateWorkspace(workspace.id, { previewPort: targetPort, previewUrl: url });
    return { url, port: targetPort };
  }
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

/** Workspaces with a turn currently streaming in this server process. DB
 * status ("running") outlives the turn — it must not gate new prompts. */
const activeTurns = new Set<number>();

async function* runTurnDrive(options: TurnDrive): AsyncGenerator<CodingStreamEvent> {
  const workspace = await getWorkspace(options.workspaceId);
  if (!workspace) {
    yield { type: "error", message: "Workspace not found." };
    return;
  }

  const resume = Boolean(options.approval);
  // Unconditional: covers resume drives too, so a double-clicked approve
  // (or two tabs) cannot interleave sendToolApprovalResponses / checkpoint
  // exports / status writes for the same workspace.
  if (activeTurns.has(workspace.id)) {
    yield { type: "error", message: "A turn is already streaming in this workspace. Wait for it to finish first." };
    return;
  }
  // A suspended strict-mode turn owns the session: a new prompt would queue
  // behind unresolved gates and never run. The UI keeps the decision cards
  // until the user resolves them, then prompts flow again.
  if (!resume && workspace.status === "waiting-approval") {
    yield { type: "error", message: "This workspace has pending approvals. Approve or deny the cards above before sending a new prompt." };
    return;
  }
  activeTurns.add(workspace.id);
  try {
    yield* runTurnDriveInner(options, workspace);
  } finally {
    activeTurns.delete(workspace.id);
  }
}

async function* runTurnDriveInner(
  options: TurnDrive,
  workspace: CodingWorkspace,
): AsyncGenerator<CodingStreamEvent> {
  const startedAt = Date.now();
  const resume = Boolean(options.approval);
  if (resume && workspace.status !== "waiting-approval") {
    yield { type: "error", message: "No approval is pending for this workspace." };
    return;
  }

  const provider = await getActiveProvider();
  if (!isProviderConfigured(provider)) {
    yield { type: "error", message: PROVIDER_NOT_CONFIGURED };
    return;
  }

  if (!isHostWorkspace(workspace) && !isSandboxConfigured()) {
    yield { type: "error", message: "Vercel Sandbox is not configured. Switch this workspace to Host mode to run without it." };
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

  const hostMode = isHostWorkspace(workspace);
  yield {
    type: "status",
    status: hostMode ? "Preparing host workspace..." : "Starting Vercel Sandbox...",
  };

  let execution: WorkspaceExecution;
  try {
    execution = await openWorkspaceExecution(workspace);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to open the execution environment.";
    await updateWorkspace(workspace.id, { status: "error", lastError: message });
    yield { type: "error", message };
    return;
  }

  const previewUrl: string | null = execution.previewUrl ?? workspace.previewUrl;

  yield {
    type: "status",
    status: hostMode ? "Host ready. Running Pi agent..." : "Sandbox ready. Running Pi agent...",
    sandboxId: execution.sandboxName,
    previewUrl,
  };

  const [{ HarnessAgent }, { createPi }] = await Promise.all([
    import("@ai-sdk/harness/agent"),
    import("@ai-sdk/harness-pi"),
  ]);

  const piProvider = buildPiProviderConfig(provider);
  const agent = new HarnessAgent({
    harness: createPi({ providers: piProvider.providers }),
    model: piProvider.modelId,
    reasoning: thinkingLevel,
    instructions: `${CODING_SYSTEM_INSTRUCTIONS}\nWorkspace preview port: ${workspace.previewPort}.`,
    auth: {
      mode: "direct",
      provider: piProvider.authProvider,
      env: piProvider.env,
    },
    builtinToolApprovalPolicy: buildApprovalPolicy(approvalMode),
    // HarnessV2 sessions resolve their sandbox through this hook. The Vercel
    // network session self-provides one; the bare LocalHostSandboxSession
    // does not, so the resolver returns the already-open execution session.
    getSandboxSession: async () => execution.session,
  });

  const sandboxSession = execution.session;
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
  const harnessSession = session;

  // Tool execution resolves the sandbox through the SESSION's resolver. A
  // checkpoint-restored session has no resolver bound — bind it to the open
  // execution session or restored builtin tools silently no-op.
  harnessSession.setSandboxSessionResolver?.(async () => execution.session);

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

    // HarnessV2 checkpoints export from the agent, not the session handle.
    let checkpoint: HarnessAgentNonDurableCheckpoint | undefined;
    try {
      checkpoint = await agent.exportCheckpoint({ session });
    } catch {
      // Export can refuse for non-durable sessions; keep the previous one.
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
        sandboxId: execution.sandboxName,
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
      sandboxId: execution.sandboxName,
      previewUrl,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Coding agent failed.";
    // An abort or stream error mid-turn must NOT destroy persisted approval
    // cards: the harness session is still suspended behind them, and wiping
    // them makes every later resume hit "No approval is pending" while the
    // workspace stays gated. Preserve whatever is on disk.
    const current = await getWorkspace(workspace.id).catch(() => null);
    // Cards newly emitted during the errored turn live only in this map
    // until the stream-end save; prefer them over the stale DB snapshot.
    const pendingApproval =
      pendingApprovals.size > 0
        ? [...pendingApprovals.values()]
        : (current?.pendingApproval ?? null);
    await updateWorkspace(workspace.id, {
      status: pendingApproval ? "waiting-approval" : "error",
      lastError: message,
      pendingApproval,
    });
    yield { type: "error", message };
  } finally {
    if (options.autoStop) {
      await stopWorkspaceSandbox(workspace).catch(() => {});
    }
  }
}
