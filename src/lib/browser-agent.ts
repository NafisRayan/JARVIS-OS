import { createHash, randomUUID } from "node:crypto";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { generateText, stepCountIs, tool } from "ai";
import { z } from "zod";
import { db } from "@/db";
import {
  browserMessages,
  browserSessions,
  type BrowserPendingAction,
} from "@/db/schema";
import { getChatModel } from "@/lib/ai";
import {
  capturePageSnapshot,
  captureViewportScreenshot,
  clampViewportPoint,
  clickElementRef,
  closeBrowserSession,
  formatSnapshotForLlm,
  getBrowserRuntimeStatus,
  getOrOpenBrowserPage,
  isWebUrl,
  openPageUrl,
  scrollPage,
  selectElementRef,
  typeElementRef,
  type BrowserPageSnapshot,
  type BrowserRuntimeMode,
  type BrowserSnapshotElement,
} from "@/lib/browser-runtime";
import { getActiveProvider } from "@/lib/providers";
import { publicErrorMessage } from "@/lib/route-errors";
import { logUsage } from "@/lib/usage";

export type BrowserApprovalMode = "safe" | "auto" | "strict";
export type BrowserSessionRecord = typeof browserSessions.$inferSelect;
export type BrowserMessageRecord = typeof browserMessages.$inferSelect;

export type BrowserStreamEvent =
  | { type: "status"; status: BrowserSessionRecord["status"]; message?: string }
  | { type: "tool"; tool: string; input: Record<string, unknown>; summary?: string }
  | { type: "tool-result"; tool: string; output: string; ok: boolean }
  | { type: "viewport"; url: string; title: string; screenshot: string; viewId: string }
  | { type: "approval-required"; action: BrowserPendingAction }
  | { type: "human-required"; action: BrowserPendingAction }
  | { type: "text"; text: string }
  | { type: "done"; session: BrowserSessionRecord }
  | { type: "error"; message: string };

const RISKY_LABEL_RE =
  /\b(buy|purchase|checkout|pay|place order|confirm order|delete|remove|cancel subscription|unsubscribe|transfer|send money|submit|sign up|create account|publish|post|send|authorize|grant)\b/i;

const SENSITIVE_FIELD_RE =
  /\b(password|passcode|pin|cvv|cvc|card number|credit card|ssn|social security|otp|2fa|verification code|secret|token)\b/i;

/**
 * Determines whether a browser tool action requires explicit user approval
 * before execution under the active approval tier.
 *
 * - "auto": allows all non-SSRF actions (still pauses on explicit `browser_wait_for_human`).
 * - "safe": allows read/navigate/scroll; pauses on sensitive/destructive clicks
 *   (checkout, buy, delete, submit, send) or typing into sensitive/password fields.
 * - "strict": pauses before every mutating or navigation action (`click`, `type`,
 *   `select`, `press`, `open`).
 */
export function classifyBrowserActionRisk(
  mode: BrowserApprovalMode,
  toolName: string,
  input: Record<string, unknown>,
  snapshot?: BrowserPageSnapshot | null,
): { requiresApproval: boolean; reason?: string } {
  if (mode === "auto") return { requiresApproval: false };

  const readOnlyTools = new Set(["browser_snapshot", "browser_scroll", "browser_back"]);
  if (readOnlyTools.has(toolName)) return { requiresApproval: false };

  if (mode === "strict") {
    return {
      requiresApproval: true,
      reason: `Strict mode requires approval before running ${toolName}.`,
    };
  }

  // "safe" mode. `press` can submit a focused form with Enter, and `open` can
  // exfiltrate data in a URL, so neither is allowed to run unreviewed.
  if (toolName === "browser_press") {
    const key = typeof input.key === "string" ? input.key : "";
    if (/^(enter|return|numpadenter)$/i.test(key.trim()) || /\+\s*(enter|return)$/i.test(key.trim())) {
      return { requiresApproval: true, reason: "Pressing Enter can submit a form." };
    }
    return { requiresApproval: false };
  }
  if (toolName === "browser_open") {
    const url = typeof input.url === "string" ? input.url : "";
    let sameOrigin = false;
    let hasPayload = false;
    try {
      const next = new URL(url);
      hasPayload = next.search.length > 1 || next.hash.length > 1;
      sameOrigin = !!snapshot?.url && new URL(snapshot.url).origin === next.origin;
    } catch {
      return { requiresApproval: true, reason: "Opening an unparseable URL." };
    }
    if (hasPayload && !sameOrigin) {
      return { requiresApproval: true, reason: `Opening ${url.slice(0, 120)} sends query data to another site.` };
    }
    return { requiresApproval: false };
  }

  // Look up the target element from the latest snapshot.
  const ref = typeof input.ref === "string" ? input.ref.replace(/^\[|\]$/g, "").trim() : null;
  const target = ref ? snapshot?.elements.find((e) => e.ref === ref) : undefined;
  const targetLabel = `${target?.name ?? ""} ${target?.type ?? ""} ${target?.role ?? ""}`.trim();

  if (toolName === "browser_click") {
    if (target?.type === "submit" || RISKY_LABEL_RE.test(targetLabel)) {
      return {
        requiresApproval: true,
        reason: `Clicking "${target?.name || ref}" may submit a form or perform a high-impact action.`,
      };
    }
    return { requiresApproval: false };
  }

  if (toolName === "browser_type") {
    if (target?.type === "password" || SENSITIVE_FIELD_RE.test(targetLabel)) {
      return {
        requiresApproval: true,
        reason: `Typing into "${target?.name || ref}" involves a sensitive field — confirm or take over manually.`,
      };
    }
    if (input.submit === true) {
      return {
        requiresApproval: true,
        reason: `Submitting text into "${target?.name || ref}" will trigger a form submission.`,
      };
    }
    return { requiresApproval: false };
  }

  if (toolName === "browser_select") {
    return { requiresApproval: false };
  }

  return { requiresApproval: false };
}

const BROWSER_SYSTEM_PROMPT = [
  "You are JARVIS Browser, an autonomous web browsing agent operating a real Chromium browser.",
  "Always call `browser_snapshot` after opening or changing a page so you act on real `[eN]` element refs.",
  "Never ask the user for passwords, 2FA codes, or payment details in chat — call `browser_wait_for_human` whenever login, CAPTCHA, 2FA, or checkout is required.",
  "Work efficiently: avoid redundant snapshots, scroll when content is below the fold, and give a concise, grounded summary of what you found or completed.",
].join(" ");

/** In-memory concurrency guard preventing two simultaneous agent turns in the
 * same browser session (e.g. double-clicked Run or Approve). */
const activeBrowserTurns = new Set<number>();

export async function listBrowserSessions(): Promise<BrowserSessionRecord[]> {
  return db.select().from(browserSessions).orderBy(desc(browserSessions.updatedAt));
}

export async function getBrowserSession(id: number): Promise<BrowserSessionRecord | null> {
  const [row] = await db.select().from(browserSessions).where(eq(browserSessions.id, id)).limit(1);
  return row ?? null;
}

export async function getBrowserSessionMessages(sessionId: number): Promise<BrowserMessageRecord[]> {
  return db
    .select()
    .from(browserMessages)
    .where(eq(browserMessages.sessionId, sessionId))
    .orderBy(asc(browserMessages.createdAt));
}

export async function createBrowserSession(input: {
  name: string;
  runtimeMode?: BrowserRuntimeMode;
  approvalMode?: BrowserApprovalMode;
}): Promise<BrowserSessionRecord> {
  const [row] = await db
    .insert(browserSessions)
    .values({
      name: input.name.trim(),
      runtimeMode: input.runtimeMode ?? getBrowserRuntimeStatus().recommendedMode,
      approvalMode: input.approvalMode ?? "safe",
      status: "idle",
    })
    .returning();
  return row;
}

export async function updateBrowserSession(
  id: number,
  patch: Partial<
    Pick<
      BrowserSessionRecord,
      | "name"
      | "runtimeMode"
      | "approvalMode"
      | "status"
      | "currentUrl"
      | "pageTitle"
      | "lastScreenshot"
      | "screenshotPageId"
      | "pendingAction"
      | "lastError"
    >
  >,
): Promise<BrowserSessionRecord | null> {
  const [row] = await db
    .update(browserSessions)
    .set({ ...patch, updatedAt: new Date() })
    .where(eq(browserSessions.id, id))
    .returning();
  return row ?? null;
}

export async function deleteBrowserSession(id: number): Promise<boolean> {
  await closeBrowserSession(id);
  const deleted = await db.delete(browserSessions).where(eq(browserSessions.id, id)).returning({ id: browserSessions.id });
  return deleted.length > 0;
}

export async function clearBrowserSessionMessages(sessionId: number): Promise<void> {
  await db.delete(browserMessages).where(eq(browserMessages.sessionId, sessionId));
}

/** After a reload, refs are re-numbered; only act if the ref still names the approved element. */
export function matchesApprovedTarget(
  approved: Pick<BrowserSnapshotElement, "role" | "name" | "tag" | "type" | "href"> | undefined,
  current: BrowserSnapshotElement | undefined,
): boolean {
  if (!approved || !current) return false;
  return (["role", "name", "tag", "type", "href"] as const).every((key) => approved[key] === current[key]);
}

const findByRef = (snapshot: BrowserPageSnapshot | null, ref: unknown) =>
  snapshot?.elements.find((el) => el.ref === String(ref ?? "").replace(/^\[|\]$/g, "").trim());

/** Digest of the URL and form contents, to notice typed data lost in a reload. */
function pageStateDigest(snapshot: BrowserPageSnapshot): string {
  const fields = snapshot.elements
    .filter((el) => !["link", "button", "tab", "menuitem"].includes(el.role))
    .map((el) => [el.role, el.name, el.type, el.value]);
  return createHash("sha256").update(JSON.stringify([snapshot.url, fields, snapshot.fieldState])).digest("hex");
}

/** Updates the session only while this action is still the one waiting. Atomic, because another
 * instance may handle the same card. Returns null when it was already handled. */
async function updateIfStillPending(
  sessionId: number,
  actionId: string,
  patch: Partial<Pick<BrowserSessionRecord, "status" | "pendingAction" | "lastError">>,
): Promise<BrowserSessionRecord | null> {
  const [row] = await db
    .update(browserSessions)
    .set({ ...patch, updatedAt: new Date() })
    .where(and(eq(browserSessions.id, sessionId), sql`${browserSessions.pendingAction}->>'actionId' = ${actionId}`))
    .returning();
  return row ?? null;
}

const waitingStatus = (pending: BrowserPendingAction | null | undefined) =>
  pending ? (pending.kind === "human" ? ("waiting-human" as const) : ("waiting-approval" as const)) : null;

/** Every screenshot gets its own id: the same browser page can show new content after a click. */
const newViewId = (pageId: string) => `${pageId}:${randomUUID()}`;
const pageOfView = (viewId: string | null | undefined) => viewId?.split(":")[0];

/** Call before acting on the page: until a new screenshot is saved, no view is safe to click on. */
const invalidateView = (sessionId: number) => updateBrowserSession(sessionId, { screenshotPageId: null });

/** Executes one concrete browser tool action and returns updated snapshot + screenshot. */
async function executeBrowserToolAction(
  sessionId: number,
  mode: BrowserRuntimeMode,
  toolName: string,
  input: Record<string, unknown>,
  restoreUrl?: string | null,
): Promise<{ output: string; snapshot: BrowserPageSnapshot; screenshot: string; viewId: string }> {
  const pooled = await getOrOpenBrowserPage(sessionId, mode, toolName === "browser_open" ? null : restoreUrl);
  const { page } = pooled;
  await invalidateView(sessionId);

  switch (toolName) {
    case "browser_open": {
      await openPageUrl(pooled, String(input.url ?? ""));
      break;
    }
    case "browser_click": {
      await clickElementRef(page, String(input.ref ?? ""));
      await new Promise((r) => setTimeout(r, 350));
      break;
    }
    case "browser_type": {
      await typeElementRef(page, String(input.ref ?? ""), String(input.text ?? ""), Boolean(input.submit));
      await new Promise((r) => setTimeout(r, 250));
      break;
    }
    case "browser_select": {
      await selectElementRef(page, String(input.ref ?? ""), String(input.value ?? ""));
      break;
    }
    case "browser_press": {
      await page.keyboard.press(String(input.key ?? "Enter"));
      await new Promise((r) => setTimeout(r, 200));
      break;
    }
    case "browser_scroll": {
      const dir = (input.direction as "down" | "up" | "top" | "bottom") || "down";
      await scrollPage(page, dir, typeof input.amount === "number" ? input.amount : 540);
      break;
    }
    case "browser_back": {
      await page.goBack({ waitUntil: "domcontentloaded", timeout: 15_000 }).catch(() => {});
      break;
    }
    case "browser_snapshot":
    default:
      break;
  }

  const snapshot = await capturePageSnapshot(page);
  const shot = await captureViewportScreenshot(page);
  return {
    output: formatSnapshotForLlm(snapshot),
    snapshot,
    screenshot: shot.dataUrl,
    viewId: newViewId(pooled.pageId),
  };
}

/** Direct manual browser operations from the UI chrome (URL bar, back, reload, click takeover). */
export async function runManualBrowserAction(
  session: BrowserSessionRecord,
  action:
    | { action: "navigate"; url: string }
    | { action: "screenshot" }
    | { action: "clickAt"; x: number; y: number; viewId?: string | null }
    | { action: "typeText"; text: string; submit?: boolean; viewId?: string | null }
    | { action: "back" }
    | { action: "reload" }
    | { action: "stop" }
    | { action: "clear" },
): Promise<{ session: BrowserSessionRecord; screenshot?: string; notice?: string }> {
  if (action.action === "stop") {
    await closeBrowserSession(session.id);
    const updated =
      (await updateBrowserSession(session.id, {
        status: "stopped",
        pendingAction: null,
      })) ?? session;
    return { session: updated };
  }

  if (action.action === "clear") {
    await clearBrowserSessionMessages(session.id);
    const updated =
      (await updateBrowserSession(session.id, {
        pendingAction: null,
        lastError: null,
        status: "idle",
      })) ?? session;
    return { session: updated };
  }

  const pooled = await getOrOpenBrowserPage(
    session.id,
    session.runtimeMode,
    action.action === "navigate" ? null : session.currentUrl,
  );
  const { page } = pooled;

  let notice: string | undefined;
  const refused =
    (action.action === "clickAt" || action.action === "typeText") &&
    session.lastScreenshot &&
    (!action.viewId || action.viewId !== session.screenshotPageId || pageOfView(action.viewId) !== pooled.pageId);
  if (!refused) await invalidateView(session.id);
  if (refused) {
    // The user was looking at another view: the page moved on without them, was
    // lost, or is held by another instance. Send back the current view instead.
    notice = isWebUrl(page.url())
      ? "The page was reloaded or changed, so your input was not sent. Check the updated page and try again."
      : "The browser was reloaded and the last page could not be reopened, so your input was not sent. Try again, or open the page from the address bar.";
  } else if (action.action === "navigate") {
    await openPageUrl(pooled, action.url);
  } else if (action.action === "clickAt") {
    const pt = clampViewportPoint(action.x, action.y);
    await page.mouse.click(pt.x, pt.y);
    await new Promise((r) => setTimeout(r, 300));
  } else if (action.action === "typeText") {
    await page.keyboard.type(action.text);
    if (action.submit) await page.keyboard.press("Enter");
    await new Promise((r) => setTimeout(r, 250));
  } else if (action.action === "back") {
    await page.goBack({ waitUntil: "domcontentloaded", timeout: 15_000 }).catch(() => {});
  } else if (action.action === "reload") {
    await page.reload({ waitUntil: "domcontentloaded", timeout: 20_000 }).catch(() => {});
  }

  const shot = await captureViewportScreenshot(page);
  const title = await page.title().catch(() => "");
  const updated =
    (await updateBrowserSession(session.id, {
      // Keep the saved URL when only a blank page is open, so it can still be restored.
      ...(isWebUrl(page.url()) ? { currentUrl: page.url(), pageTitle: title } : {}),
      lastScreenshot: shot.dataUrl,
      screenshotPageId: newViewId(pooled.pageId),
      lastError: null,
    })) ?? session;

  return { session: updated, screenshot: shot.dataUrl, ...(notice ? { notice } : {}) };
}

/** True when an approved ref or key press can no longer be trusted on this instance. */
async function approvedTargetLost(session: BrowserSessionRecord, pending: BrowserPendingAction): Promise<boolean> {
  if (pending.tool === "browser_open") return false;
  const pooled = await getOrOpenBrowserPage(session.id, session.runtimeMode, session.currentUrl);
  // Compare page ids, not whether this call reopened it: a screenshot may already have reopened the page.
  if (pooled.pageId === pending.pageId) return false;
  // Without a ref the action needs the keyboard focus, which is gone.
  if (!pending.input.ref) return true;
  const snapshot = await capturePageSnapshot(pooled.page);
  // Passwords are never captured, so a typed one cannot be shown to be intact.
  if (snapshot.elements.some((el) => el.type === "password")) return true;
  if (!pending.pageState || pending.pageState !== pageStateDigest(snapshot)) return true;
  // Identical twins (two "Delete" buttons) cannot be told apart if the order changed.
  const lookalikes = snapshot.elements.filter((el) => matchesApprovedTarget(pending.target, el));
  return lookalikes.length !== 1 || lookalikes[0] !== findByRef(snapshot, pending.input.ref);
}

/**
 * Runs an autonomous agent browser turn, streaming structured NDJSON events
 * (tool calls, live JPEG viewport frames, approval/human-takeover cards, and
 * final assistant text).
 */
export async function* streamBrowserTurn(options: {
  sessionId: number;
  prompt?: string;
  approvalMode?: BrowserApprovalMode;
  maxSteps?: number;
  approvalDecision?: { actionId: string; approved: boolean };
  resumeHuman?: boolean;
  abortSignal?: AbortSignal;
}): AsyncGenerator<BrowserStreamEvent> {
  const session = await getBrowserSession(options.sessionId);
  if (!session) {
    yield { type: "error", message: "Browser session not found." };
    return;
  }

  if (activeBrowserTurns.has(session.id)) {
    yield {
      type: "error",
      message: "A browser turn is already running in this session. Wait for it to finish first.",
    };
    return;
  }

  activeBrowserTurns.add(session.id);
  const startedAt = Date.now();
  const recordedEvents: BrowserStreamEvent[] = [];
  const emit = (ev: BrowserStreamEvent) => {
    recordedEvents.push(ev);
    return ev;
  };

  // The latest page shown this turn; `currentUrl` stays on the last real page when
  // one is blank. Saved at every step, because a stopped turn may never reach its end.
  const shown: Partial<
    Pick<BrowserSessionRecord, "currentUrl" | "pageTitle" | "lastScreenshot" | "screenshotPageId">
  > = {};
  const recordShown = async (snapshot: BrowserPageSnapshot, screenshot: string, viewId: string) => {
    if (isWebUrl(snapshot.url)) Object.assign(shown, { currentUrl: snapshot.url, pageTitle: snapshot.title });
    Object.assign(shown, { lastScreenshot: screenshot, screenshotPageId: viewId });
    await updateBrowserSession(session.id, shown);
  };

  // True while the session is saved as running.
  let unfinished = false;
  // The approval or takeover this turn asked for, if any.
  let suspendedAction: BrowserPendingAction | null = null;

  /** Takes a waiting card, so that no other instance can act on it too. */
  const claim = async (pending: BrowserPendingAction) => {
    const claimed = await updateIfStillPending(session.id, pending.actionId, { status: "running", pendingAction: null });
    unfinished = Boolean(claimed);
    return unfinished;
  };
  const alreadyHandled: BrowserStreamEvent = {
    type: "error",
    message: "This request was already handled. Reload the session to see its current state.",
  };
  /** Saves how the turn ended. A waiting card keeps its status and is never written
   * again: if it is gone, another instance handled it and owns the session now. */
  const endTurn = async (status: BrowserSessionRecord["status"], lastError?: string | null) => {
    const waiting = suspendedAction ?? session.pendingAction;
    const kept = waiting && (await updateIfStillPending(session.id, waiting.actionId, { lastError }));
    unfinished = false;
    if (kept) return kept;
    return suspendedAction ? getBrowserSession(session.id) : updateBrowserSession(session.id, { status, lastError });
  };

  try {
    const approvalMode = options.approvalMode ?? session.approvalMode;
    let effectivePrompt = options.prompt?.trim() ?? "";
    // What the model last saw. Resumed turns hand it refs up front, so the risk
    // check must start from that same snapshot or risky clicks go unrecognised.
    let latestSnapshot: BrowserPageSnapshot | null = null;

    // Handle resuming from a pending approval card
    if (options.approvalDecision) {
      const pending = session.pendingAction;
      if (!pending || pending.actionId !== options.approvalDecision.actionId) {
        yield { type: "error", message: "No matching approval is pending for this session." };
        return;
      }

      // Taken before anything runs: a failed action may still have gone through, so
      // it has to be proposed again rather than approved twice.
      const lost = options.approvalDecision.approved && (await approvedTargetLost(session, pending));
      if (!(await claim(pending))) {
        yield alreadyHandled;
        return;
      }

      if (!options.approvalDecision.approved) {
        effectivePrompt = `The user DENIED the proposed action ${pending.tool} (${pending.reason}). Acknowledge this and either find an alternative safe approach or ask how to proceed.`;
      } else if (lost) {
        const { page, pageId } = await getOrOpenBrowserPage(session.id, session.runtimeMode, session.currentUrl);
        const shot = await captureViewportScreenshot(page);
        const viewId = newViewId(pageId);
        Object.assign(shown, { lastScreenshot: shot.dataUrl, screenshotPageId: viewId });
        const url = page.url();
        const title = await page.title().catch(() => "");
        await updateBrowserSession(session.id, shown);
        yield emit({ type: "viewport", url, title, screenshot: shot.dataUrl, viewId });
        effectivePrompt = `The user approved ${pending.tool} (${pending.reason}), but the browser had to reload and the page no longer matches, so nothing was executed. Take a fresh browser_snapshot and propose the step again.`;
      } else {
        yield emit({ type: "status", status: "running", message: `Executing approved ${pending.tool}…` });
        const executed = await executeBrowserToolAction(
          session.id,
          session.runtimeMode,
          pending.tool,
          pending.input,
          session.currentUrl,
        );
        latestSnapshot = executed.snapshot;
        await recordShown(executed.snapshot, executed.screenshot, executed.viewId);
        yield emit({
          type: "viewport",
          url: executed.snapshot.url,
          title: executed.snapshot.title,
          screenshot: executed.screenshot,
          viewId: executed.viewId,
        });
        yield emit({ type: "tool-result", tool: pending.tool, output: executed.output, ok: true });
        effectivePrompt = `The user APPROVED and we executed ${pending.tool}. Continue completing the user's task based on this updated page snapshot:\n\n${executed.output}`;
      }
    } else if (options.resumeHuman) {
      if (!session.pendingAction || session.pendingAction.kind !== "human") {
        yield { type: "error", message: "Session is not waiting for human takeover." };
        return;
      }
      const pooled = await getOrOpenBrowserPage(session.id, session.runtimeMode, session.currentUrl);
      const snap = await capturePageSnapshot(pooled.page);
      const shot = await captureViewportScreenshot(pooled.page);
      if (!(await claim(session.pendingAction))) {
        yield alreadyHandled;
        return;
      }
      latestSnapshot = snap;
      const viewId = newViewId(pooled.pageId);
      await recordShown(snap, shot.dataUrl, viewId);
      yield emit({ type: "viewport", url: snap.url, title: snap.title, screenshot: shot.dataUrl, viewId });
      const lost = pooled.pageId !== session.pendingAction.pageId
        ? " The page was reloaded or reopened since then, so the step (for example a login) may be lost: check the page before relying on it."
        : "";
      effectivePrompt = `The user completed the manual browser step (${session.pendingAction.reason}).${lost} Continue completing the task from this updated page snapshot:\n\n${formatSnapshotForLlm(snap)}`;
    } else {
      if (!effectivePrompt) {
        yield { type: "error", message: "Prompt cannot be empty." };
        return;
      }
      if (session.pendingAction) {
        yield {
          type: "error",
          message: "Resolve the pending approval or human-takeover card before sending a new prompt.",
        };
        return;
      }
      await db.insert(browserMessages).values({
        sessionId: session.id,
        role: "user",
        content: effectivePrompt,
      });
    }

    unfinished = true;
    await updateBrowserSession(session.id, {
      status: "running",
      approvalMode,
      lastError: null,
    });
    yield emit({ type: "status", status: "running", message: "Agent browsing…" });

    const provider = await getActiveProvider();
    const model = await getChatModel(provider);

    // Load recent conversation history for multi-turn context (capped to last 12 messages)
    const history = await getBrowserSessionMessages(session.id);
    const recentHistory = history
      .slice(-12)
      .filter((m) => m.role === "user" || m.role === "assistant")
      .map((m) => ({
        role: m.role as "user" | "assistant",
        content: m.content,
      }));

    const stepQueue: BrowserStreamEvent[] = [];

    // The model may call tools in parallel; run them one at a time so each is
    // checked against the page it will act on.
    let queue: Promise<unknown> = Promise.resolve();
    // Every tool goes through here, including the ones that only pause the turn.
    const enqueue = (next: () => Promise<string>): Promise<string> => {
      const run = queue.then(() => {
        if (suspendedAction) {
          return "Execution paused pending user action. Stop calling tools and summarize what is awaiting the user.";
        }
        // Stop must also cancel calls that were still waiting in the queue.
        if (options.abortSignal?.aborted) return "Stopped by the user. Nothing was done.";
        return next();
      });
      queue = run.catch(() => {});
      return run;
    };
    // Saved at once: a dropped stream may never reach the end of the turn.
    const suspend = async (action: BrowserPendingAction) => {
      suspendedAction = action;
      await updateBrowserSession(session.id, { status: waitingStatus(action) ?? "running", pendingAction: action });
      stepQueue.push(emit({ type: action.kind === "human" ? "human-required" : "approval-required", action }));
    };
    const runOrSuspend = (toolName: string, input: Record<string, unknown>) =>
      enqueue(() => runNext(toolName, input));
    const runNext = async (toolName: string, input: Record<string, unknown>): Promise<string> => {
      if (approvalMode !== "auto" && "ref" in input && !findByRef(latestSnapshot, input.ref)) {
        return `Element ${String(input.ref)} is not in the latest snapshot, so nothing was done. Call browser_snapshot and use its refs.`;
      }
      const risk = classifyBrowserActionRisk(approvalMode, toolName, input, latestSnapshot);
      if (risk.requiresApproval) {
        const reason = risk.reason ?? `Approve ${toolName}`;
        await suspend({
          actionId: randomUUID(),
          kind: "approval",
          tool: toolName,
          reason,
          input,
          target: findByRef(latestSnapshot, input.ref),
          pageId: pageOfView(shown.screenshotPageId ?? session.screenshotPageId),
          pageState: latestSnapshot ? pageStateDigest(latestSnapshot) : undefined,
          createdAt: new Date().toISOString(),
        });
        return `APPROVAL_REQUIRED: ${reason}. Stop calling tools now and explain to the user what you are asking to approve.`;
      }

      stepQueue.push(emit({ type: "tool", tool: toolName, input }));
      const res = await executeBrowserToolAction(
        session.id,
        session.runtimeMode,
        toolName,
        input,
        shown.currentUrl ?? session.currentUrl,
      );
      latestSnapshot = res.snapshot;
      await recordShown(res.snapshot, res.screenshot, res.viewId);
      stepQueue.push(
        emit({
          type: "viewport",
          url: res.snapshot.url,
          title: res.snapshot.title,
          screenshot: res.screenshot,
          viewId: res.viewId,
        }),
      );
      stepQueue.push(emit({ type: "tool-result", tool: toolName, output: res.output.slice(0, 800), ok: true }));
      return res.output;
    };

    const browserTools = {
      browser_open: tool({
        description: "Navigate the browser to a public http(s) URL and return a compact interactive snapshot.",
        inputSchema: z.object({ url: z.string().min(1).max(2048) }),
        execute: async ({ url }) => runOrSuspend("browser_open", { url }),
      }),
      browser_snapshot: tool({
        description: "Capture the current page's interactive elements ([e1], [e2], ...) and visible text.",
        inputSchema: z.object({}),
        execute: async () => runOrSuspend("browser_snapshot", {}),
      }),
      browser_click: tool({
        description: "Click an interactive element by its snapshot ref (e.g. 'e12').",
        inputSchema: z.object({ ref: z.string().min(2).max(16) }),
        execute: async ({ ref }) => runOrSuspend("browser_click", { ref }),
      }),
      browser_type: tool({
        description: "Fill text into an input or textarea by its snapshot ref (e.g. 'e4'). Set submit=true to press Enter.",
        inputSchema: z.object({
          ref: z.string().min(2).max(16),
          text: z.string().max(4000),
          submit: z.boolean().optional(),
        }),
        execute: async ({ ref, text, submit }) => runOrSuspend("browser_type", { ref, text, submit }),
      }),
      browser_select: tool({
        description: "Select an option value in a <select> element by its snapshot ref.",
        inputSchema: z.object({
          ref: z.string().min(2).max(16),
          value: z.string().max(256),
        }),
        execute: async ({ ref, value }) => runOrSuspend("browser_select", { ref, value }),
      }),
      browser_press: tool({
        description: "Press a keyboard key (e.g. 'Enter', 'Escape', 'Tab', 'ArrowDown').",
        inputSchema: z.object({ key: z.string().min(1).max(32) }),
        execute: async ({ key }) => runOrSuspend("browser_press", { key }),
      }),
      browser_scroll: tool({
        description: "Scroll the current page up, down, to top, or to bottom.",
        inputSchema: z.object({
          direction: z.enum(["down", "up", "top", "bottom"]),
          amount: z.number().int().min(100).max(2000).optional(),
        }),
        execute: async ({ direction, amount }) => runOrSuspend("browser_scroll", { direction, amount }),
      }),
      browser_back: tool({
        description: "Navigate back to the previous page in browser history.",
        inputSchema: z.object({}),
        execute: async () => runOrSuspend("browser_back", {}),
      }),
      browser_wait_for_human: tool({
        description:
          "Pause execution and hand control of the browser to the user for login, 2FA, CAPTCHA, or payment. Never ask for passwords in chat.",
        inputSchema: z.object({ reason: z.string().min(3).max(400) }),
        execute: ({ reason }) =>
          enqueue(async () => {
            await suspend({
              actionId: randomUUID(),
              kind: "human",
              tool: "browser_wait_for_human",
              reason,
              input: { reason },
              pageId: pageOfView(shown.screenshotPageId ?? session.screenshotPageId),
              createdAt: new Date().toISOString(),
            });
            return `HUMAN_TAKEOVER_REQUESTED: ${reason}. Stop calling tools and instruct the user to complete this step in the live viewport, then click Resume.`;
          }),
      }),
    };

    const maxSteps = Math.max(2, Math.min(30, options.maxSteps ?? 18));
    const messagesForModel =
      options.approvalDecision || options.resumeHuman
        ? [...recentHistory, { role: "user" as const, content: effectivePrompt }]
        : recentHistory;

    const result = await generateText({
      model,
      system: BROWSER_SYSTEM_PROMPT,
      messages: messagesForModel,
      tools: browserTools,
      stopWhen: stepCountIs(maxSteps),
      abortSignal: options.abortSignal,
    });

    // Flush queued tool/viewport/approval events to the client
    for (const ev of stepQueue) {
      yield ev;
    }

    // Assigned only inside the suspend closure, so TS narrows it to null here;
    // re-read through an explicit type.
    const suspended: BrowserPendingAction | null = suspendedAction as BrowserPendingAction | null;

    const finalText = result.text?.trim() || (suspended ? suspended.reason : "Done.");
    yield emit({ type: "text", text: finalText });

    await db.insert(browserMessages).values({
      sessionId: session.id,
      role: "assistant",
      content: finalText,
      events: recordedEvents,
    });

    const updated = (await endTurn("idle", null)) ?? session;

    void logUsage({
      route: "/api/browser",
      model: provider.model,
      promptTokens: result.usage?.inputTokens ?? 0,
      completionTokens: result.usage?.outputTokens ?? 0,
      durationMs: Date.now() - startedAt,
    }).catch(() => {});

    yield { type: "done", session: updated };
  } catch (err) {
    // The message may hide the cause, so keep it in the log. A stop is not a failure.
    if (!options.abortSignal?.aborted) console.error(err);
    const message = publicErrorMessage(err, "Browser agent failed.");
    await endTurn("error", message);
    yield { type: "error", message };
  } finally {
    // The client dropped the stream, so neither ending above ran.
    if (unfinished) await endTurn("idle").catch(() => null);
    activeBrowserTurns.delete(session.id);
  }
}
