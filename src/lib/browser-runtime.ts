import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { assertPublicUrl } from "@/lib/safe-fetch";

/**
 * High-performance Playwright/CDP runtime for JARVIS Agent Browser.
 *
 * Supports two substrates:
 *  - "host": launches local headless Chromium (auto-detects Chrome/Chromium or
 *    JARVIS_CHROME_PATH; zero cloud dependency, ideal for PC / VPS).
 *  - "cloud": connects over CDP via BROWSER_WS_URL / BROWSERBASE_WS_URL /
 *    STEEL_WS_URL (ideal for Vercel serverless deployments).
 *
 * Performance & safety features:
 *  - Dynamic runtime import of `playwright-core` so non-browser routes pay
 *    zero cold-start cost.
 *  - Session pool with LRU eviction (max 3 concurrent browsers) and 5-minute
 *    idle TTL reaper so zombie Chromium processes never accumulate.
 *  - SSRF protection via `assertPublicUrl()` on every navigation and request
 *    route interception (blocks loopback, RFC1918, cloud metadata, file://).
 *  - Compact interactive DOM/ARIA snapshot with `[e1]`..`[eN]` refs (~90%
 *    smaller than raw HTML) and JPEG quality-65 screenshots for fast streaming.
 */

export type BrowserRuntimeMode = "host" | "cloud";

export type BrowserSnapshotElement = {
  ref: string;
  role: string;
  name: string;
  tag: string;
  type?: string;
  value?: string;
  href?: string;
  disabled?: boolean;
};

export type BrowserPageSnapshot = {
  url: string;
  title: string;
  textExcerpt: string;
  elements: BrowserSnapshotElement[];
  /** Full contents of every form control, untruncated. Server-side only: may hold typed data. */
  fieldState?: string;
};

export type BrowserViewportShot = {
  dataUrl: string;
  width: number;
  height: number;
};

export const VIEWPORT_WIDTH = 1280;
export const VIEWPORT_HEIGHT = 720;
const MAX_POOL_SIZE = 3;
const IDLE_TTL_MS = 5 * 60_000;
const NAV_TIMEOUT_MS = 20_000;
const ACTION_TIMEOUT_MS = 10_000;
const MAX_SNAPSHOT_ELEMENTS = 140;
const MAX_TEXT_EXCERPT_CHARS = 3_500;

/** Hostnames of common analytics/ad trackers blocked to speed up page loads. */
const BLOCKED_TRACKER_HOSTS = [
  "googletagmanager.com",
  "google-analytics.com",
  "doubleclick.net",
  "facebook.net",
  "hotjar.com",
  "segment.io",
  "mixpanel.com",
];

// Minimal structural types so `playwright-core` stays an optional runtime dep
// without breaking TypeScript builds when not installed.
interface PwRoute {
  request(): { url(): string; resourceType(): string };
  abort(errorCode?: string): Promise<void>;
  continue(): Promise<void>;
}
interface PwLocator {
  first(): PwLocator;
  count(): Promise<number>;
  click(opts?: { timeout?: number }): Promise<void>;
  fill(value: string, opts?: { timeout?: number }): Promise<void>;
  selectOption(value: string, opts?: { timeout?: number }): Promise<unknown>;
  scrollIntoViewIfNeeded(opts?: { timeout?: number }): Promise<void>;
}
interface PwPage {
  goto(url: string, opts?: { waitUntil?: string; timeout?: number }): Promise<unknown>;
  goBack(opts?: { waitUntil?: string; timeout?: number }): Promise<unknown>;
  reload(opts?: { waitUntil?: string; timeout?: number }): Promise<unknown>;
  url(): string;
  title(): Promise<string>;
  evaluate<T, A = void>(fn: (arg: A) => T, arg?: A): Promise<T>;
  locator(selector: string): PwLocator;
  keyboard: { press(key: string): Promise<void>; type(text: string): Promise<void> };
  mouse: {
    click(x: number, y: number): Promise<void>;
    wheel(dx: number, dy: number): Promise<void>;
  };
  screenshot(opts?: { type?: "jpeg" | "png"; quality?: number; fullPage?: boolean }): Promise<Buffer>;
  route(pattern: string, handler: (route: PwRoute) => Promise<void> | void): Promise<void>;
  waitForLoadState(state?: string, opts?: { timeout?: number }): Promise<void>;
  waitForTimeout(ms: number): Promise<void>;
  close(): Promise<void>;
  isClosed(): boolean;
  context(): PwContext;
}
interface PwContext {
  newCDPSession(page: PwPage): Promise<{ send(method: string): Promise<unknown>; detach(): Promise<void> }>;
  newPage(): Promise<PwPage>;
  pages(): PwPage[];
  close(): Promise<void>;
}
interface PwBrowser {
  newContext(opts?: Record<string, unknown>): Promise<PwContext>;
  contexts(): PwContext[];
  close(): Promise<void>;
  isConnected(): boolean;
}
interface PwChromium {
  launch(opts?: Record<string, unknown>): Promise<PwBrowser>;
  connectOverCDP(wsUrl: string, opts?: Record<string, unknown>): Promise<PwBrowser>;
}
interface PlaywrightLike {
  chromium: PwChromium;
}

type PooledBrowser = {
  sessionId: number;
  /** Identifies this exact page; reopening it or opening a URL gives a new id, even at the same URL. */
  pageId: string;
  mode: BrowserRuntimeMode;
  browser: PwBrowser;
  context: PwContext;
  page: PwPage;
  lastUsedAt: number;
};

const pool = new Map<number, PooledBrowser>();
/** Opens in flight, so simultaneous requests share one browser instead of leaking one. */
const opening = new Map<number, Promise<PooledBrowser>>();
let reaperTimer: ReturnType<typeof setInterval> | null = null;

function ensureReaper() {
  if (reaperTimer) return;
  reaperTimer = setInterval(() => {
    const now = Date.now();
    for (const [id, entry] of pool.entries()) {
      if (now - entry.lastUsedAt > IDLE_TTL_MS || !entry.browser.isConnected() || entry.page.isClosed()) {
        pool.delete(id);
        void closeEntry(entry);
      }
    }
    if (pool.size === 0 && reaperTimer) {
      clearInterval(reaperTimer);
      reaperTimer = null;
    }
  }, 60_000);
  reaperTimer.unref?.();
}

async function closeEntry(entry: PooledBrowser): Promise<void> {
  try {
    // For a CDP connection this disconnects, which ends the hosted session;
    // leaving the socket open keeps consuming the provider's browser minutes.
    await entry.browser.close();
  } catch {
    // Best-effort cleanup.
  }
}

export function getCloudBrowserWsUrl(env: Partial<NodeJS.ProcessEnv> = process.env): string | null {
  return (
    env.BROWSER_WS_URL?.trim() ||
    env.BROWSERBASE_WS_URL?.trim() ||
    env.STEEL_WS_URL?.trim() ||
    null
  );
}

/** Detect an installed Chrome, Chromium or Edge binary on the host machine. */
export function detectHostChromeExecutable(env: Partial<NodeJS.ProcessEnv> = process.env): string | null {
  const override = env.JARVIS_CHROME_PATH?.trim() || env.CHROME_PATH?.trim();
  const candidates =
    process.platform === "win32"
      ? [
          ...(override ? [override] : []),
          "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
          "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
          ...(env.LOCALAPPDATA ? [`${env.LOCALAPPDATA}\\Google\\Chrome\\Application\\chrome.exe`] : []),
          // Edge installs under (x86) even on 64-bit Windows.
          "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
          "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
        ]
      : process.platform === "darwin"
        ? [
            ...(override ? [override] : []),
            "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
            "/Applications/Chromium.app/Contents/MacOS/Chromium",
            "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
          ]
        : [
            ...(override ? [override] : []),
            "/usr/bin/google-chrome",
            "/usr/bin/google-chrome-stable",
            "/usr/bin/chromium",
            "/usr/bin/chromium-browser",
            "/usr/bin/microsoft-edge",
          ];
  return candidates.find((p) => existsSync(p)) ?? null;
}

export function getBrowserRuntimeStatus(env: Partial<NodeJS.ProcessEnv> = process.env) {
  const cloudWs = getCloudBrowserWsUrl(env);
  const hostChrome = detectHostChromeExecutable(env);
  return {
    cloudConfigured: Boolean(cloudWs),
    hostChromeDetected: Boolean(hostChrome),
    recommendedMode: (cloudWs ? "cloud" : "host") as BrowserRuntimeMode,
  };
}

/** Validates a browser navigation target against SSRF & dangerous schemes. */
export async function validateBrowserUrl(raw: string): Promise<string> {
  const trimmed = raw.trim();
  if (!trimmed) throw new Error("URL cannot be empty.");
  const withScheme = /^https?:\/\//i.test(trimmed) || /^[a-z][a-z0-9+.-]*:/i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  const parsed = await assertPublicUrl(withScheme);
  return parsed.toString();
}

async function loadPlaywright(): Promise<PlaywrightLike> {
  // A literal specifier lets Next's file tracing ship the package to serverless
  // functions; `serverExternalPackages` keeps it out of the bundle itself.
  return (await import("playwright-core")) as unknown as PlaywrightLike;
}

/** Evicts the least-recently-used pooled session when at capacity. */
async function evictLruIfNeeded(keepSessionId: number): Promise<void> {
  if (pool.size < MAX_POOL_SIZE) return;
  let oldestId: number | null = null;
  let oldestTime = Infinity;
  for (const [id, entry] of pool.entries()) {
    if (id === keepSessionId) continue;
    if (entry.lastUsedAt < oldestTime) {
      oldestTime = entry.lastUsedAt;
      oldestId = id;
    }
  }
  if (oldestId !== null) {
    const entry = pool.get(oldestId);
    pool.delete(oldestId);
    if (entry) await closeEntry(entry);
  }
}

async function attachRequestGuards(page: PwPage): Promise<void> {
  await page.route("**/*", async (route) => {
    const req = route.request();
    const url = req.url();
    const resourceType = req.resourceType();

    // Skip heavy media/fonts and known trackers for 2–4x faster browsing.
    if (resourceType === "media" || resourceType === "font") {
      await route.abort("blockedbyclient");
      return;
    }
    try {
      const parsed = new URL(url);
      if (BLOCKED_TRACKER_HOSTS.some((h) => parsed.hostname === h || parsed.hostname.endsWith(`.${h}`))) {
        await route.abort("blockedbyclient");
        return;
      }
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        await assertPublicUrl(parsed);
      } else if (parsed.protocol !== "data:" && parsed.protocol !== "blob:" && parsed.protocol !== "about:") {
        await route.abort("blockedbyclient");
        return;
      }
      await route.continue();
    } catch {
      await route.abort("blockedbyclient");
    }
  });
}

/** False for about:blank and Chrome's own error page, which are never worth saving as a session's URL. */
export const isWebUrl = (url: string | null | undefined): url is string => /^https?:/i.test(url ?? "");

/** Brings a blank page back to the session's last URL. Leaves it blank when that fails. */
async function restorePage(entry: PooledBrowser, restoreUrl: string): Promise<PooledBrowser> {
  try {
    await openPageUrl(entry, restoreUrl);
  } catch {
    // Blocked or unreachable: the next call tries again, or the agent navigates.
  }
  return entry;
}

export async function getOrOpenBrowserPage(
  sessionId: number,
  mode: BrowserRuntimeMode,
  /** Last known URL: serverless instances do not share the pool. */
  restoreUrl?: string | null,
): Promise<PooledBrowser> {
  // Vercel functions have no local Chrome, so a session saved as Host cannot run there.
  const usableMode = mode === "host" && process.env.VERCEL && getCloudBrowserWsUrl() ? "cloud" : mode;

  const inFlight = opening.get(sessionId);
  if (inFlight) {
    const opened = await inFlight;
    if (opened.mode === usableMode) return opened;
  }
  const existing = pool.get(sessionId);
  const live =
    existing && existing.mode === usableMode && existing.browser.isConnected() && !existing.page.isClosed();
  if (live) existing.lastUsedAt = Date.now();
  // A live page that is still blank failed to restore earlier, so try again.
  const needsRestore = isWebUrl(restoreUrl) && !(live && isWebUrl(existing.page.url()));
  if (live && !needsRestore) return existing;

  const opened = (async () => {
    const entry = live ? existing : await openBrowserPage(sessionId, usableMode, existing);
    return needsRestore ? restorePage(entry, restoreUrl) : entry;
  })();
  opening.set(sessionId, opened);
  try {
    return await opened;
  } finally {
    if (opening.get(sessionId) === opened) opening.delete(sessionId);
  }
}

async function openBrowserPage(
  sessionId: number,
  mode: BrowserRuntimeMode,
  existing: PooledBrowser | undefined,
): Promise<PooledBrowser> {
  if (existing) {
    pool.delete(sessionId);
    await closeEntry(existing);
  }

  await evictLruIfNeeded(sessionId);
  const pw = await loadPlaywright();

  let browser: PwBrowser;
  if (mode === "cloud") {
    const wsUrl = getCloudBrowserWsUrl();
    if (!wsUrl) {
      throw new Error("Cloud browser is not configured. Set BROWSER_WS_URL (Browserbase, Steel, or Browserless) or switch to Host mode.");
    }
    browser = await pw.chromium.connectOverCDP(wsUrl, { timeout: NAV_TIMEOUT_MS });
  } else {
    const executablePath = detectHostChromeExecutable();
    browser = await pw.chromium.launch({
      headless: true,
      ...(executablePath ? { executablePath } : {}),
      args: [
        "--disable-dev-shm-usage",
        "--disable-gpu",
        "--disable-background-networking",
        "--disable-default-apps",
        "--no-first-run",
        "--mute-audio",
      ],
    }).catch((err: unknown) => {
      // Playwright's own message suggests a download that is not needed here.
      if (!/Executable doesn't exist/i.test(String(err))) throw err;
      throw new Error(
        "No local browser found. Install Chrome or Edge, set JARVIS_CHROME_PATH to its program file, or set BROWSER_WS_URL to use a hosted browser.",
      );
    });
  }

  let context: PwContext;
  let page: PwPage;
  try {
    context = await browser.newContext({
      viewport: { width: VIEWPORT_WIDTH, height: VIEWPORT_HEIGHT },
      ignoreHTTPSErrors: false,
      userAgent:
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36",
    });
    page = await context.newPage();
    await attachRequestGuards(page);
  } catch (err) {
    await browser.close().catch(() => {});
    throw err;
  }

  const entry: PooledBrowser = {
    sessionId,
    pageId: randomUUID(),
    mode,
    browser,
    context,
    page,
    lastUsedAt: Date.now(),
  };
  pool.set(sessionId, entry);
  ensureReaper();
  return entry;
}

export async function closeBrowserSession(sessionId: number): Promise<void> {
  await opening.get(sessionId)?.catch(() => {});
  const entry = pool.get(sessionId);
  if (!entry) return;
  pool.delete(sessionId);
  await closeEntry(entry);
}

/** Captures a fast, compact JPEG screenshot suitable for NDJSON streaming. */
export async function captureViewportScreenshot(page: PwPage): Promise<BrowserViewportShot> {
  const buf = await page.screenshot({ type: "jpeg", quality: 65, fullPage: false });
  return {
    dataUrl: `data:image/jpeg;base64,${buf.toString("base64")}`,
    width: VIEWPORT_WIDTH,
    height: VIEWPORT_HEIGHT,
  };
}

/**
 * Settle the page before snapshotting or acting on refs: wait out any
 * in-flight navigation, then a short delay for late SPA rendering. Without
 * this, snapshot evaluate calls hit "Execution context was destroyed" and
 * ref locators race pages that are still loading.
 */
export async function settleBrowserPage(page: PwPage, delayMs = 250): Promise<void> {
  await page.waitForLoadState("load", { timeout: ACTION_TIMEOUT_MS }).catch(() => {});
  await page.waitForTimeout(delayMs);
}

/** Extracts a compact interactive accessibility snapshot with stable `[eN]`
 * data-jarvis-ref attributes injected onto visible interactive DOM nodes.
 * ~90% fewer tokens than raw HTML while keeping exact click/type targeting. */
export async function capturePageSnapshot(page: PwPage): Promise<BrowserPageSnapshot> {
  await settleBrowserPage(page);
  const url = page.url();
  const title = await page.title().catch(() => "");

  const runSnapshot = () =>
    page.evaluate(
    ({ maxEls, maxChars }) => {
      // Clear previous refs
      document.querySelectorAll("[data-jarvis-ref]").forEach((el) => el.removeAttribute("data-jarvis-ref"));

      const selector = [
        "a[href]",
        "button",
        "input:not([type='hidden'])",
        "textarea",
        "select",
        "[role='button']",
        "[role='link']",
        "[role='textbox']",
        "[role='combobox']",
        "[role='checkbox']",
        "[role='radio']",
        "[role='tab']",
        "[role='menuitem']",
        "[contenteditable]:not([contenteditable='false'])",
      ].join(",");

      const nodes = Array.from(document.querySelectorAll<HTMLElement>(selector));
      const out: BrowserSnapshotElement[] = [];
      let idx = 1;

      for (const el of nodes) {
        if (out.length >= maxEls) break;
        const rect = el.getBoundingClientRect();
        if (rect.width < 2 || rect.height < 2) continue;
        const style = window.getComputedStyle(el);
        if (style.visibility === "hidden" || style.display === "none" || style.opacity === "0") continue;

        const ref = `e${idx++}`;
        el.setAttribute("data-jarvis-ref", ref);

        const tag = el.tagName.toLowerCase();
        const role =
          el.getAttribute("role") ||
          (tag === "a"
            ? "link"
            : tag === "button"
              ? "button"
              : tag === "textarea"
                ? "textbox"
                : tag === "select"
                  ? "combobox"
                  : tag === "input"
                    ? (el as HTMLInputElement).type || "textbox"
                    : tag);

        const ariaLabel = el.getAttribute("aria-label") || el.getAttribute("placeholder") || el.getAttribute("title") || "";
        const text = (ariaLabel || el.innerText || el.textContent || "").replace(/\s+/g, " ").trim().slice(0, 90);
        const inputEl = el as HTMLInputElement;
        const isPassword = tag === "input" && inputEl.type === "password";

        out.push({
          ref,
          role,
          name: text || `(unnamed ${role})`,
          tag,
          type: tag === "input" ? inputEl.type : undefined,
          value:
            tag === "input" && (inputEl.type === "checkbox" || inputEl.type === "radio")
              ? inputEl.checked
                ? "checked"
                : undefined
              : !isPassword && (tag === "input" || tag === "textarea" || tag === "select") && inputEl.value
              ? String(inputEl.value).slice(0, 60)
              : el.isContentEditable || role === "textbox"
              ? (el.innerText || "").replace(/\s+/g, " ").trim().slice(0, 60) || undefined
              : el.getAttribute("aria-checked") === "true"
              ? "checked"
              : undefined,
          href: tag === "a" ? (el as HTMLAnchorElement).href?.slice(0, 140) : undefined,
          disabled: Boolean((el as HTMLButtonElement).disabled || el.getAttribute("aria-disabled") === "true") || undefined,
        });
      }

      const rawText = (document.body?.innerText || "").replace(/\s+/g, " ").trim().slice(0, maxChars);
      // Unlike `elements`, not truncated or limited to what is visible, so a
      // reload that loses part of a long message is still noticed.
      const controls = Array.from(
        document.querySelectorAll<HTMLElement>(
          "input:not([type='hidden']):not([type='password']),textarea,select,[contenteditable]:not([contenteditable='false'])," +
            "[role='textbox'],[role='searchbox'],[role='combobox'],[role='slider'],[role='spinbutton'],[aria-checked]",
        ),
      ).map((el) => {
        if (el instanceof HTMLInputElement) return [el.type, el.name, el.value, el.checked];
        if (el instanceof HTMLTextAreaElement) return [el.name, el.value];
        if (el instanceof HTMLSelectElement) return [el.name, Array.from(el.selectedOptions, (o) => o.value)];
        return [el.innerText, el.getAttribute("aria-checked"), el.getAttribute("aria-valuenow")];
      });
      return { textExcerpt: rawText, elements: out, fieldState: JSON.stringify(controls) };
    },
    { maxEls: MAX_SNAPSHOT_ELEMENTS, maxChars: MAX_TEXT_EXCERPT_CHARS },
  );
  // A navigation started mid-evaluate destroys the execution context; retry
  // once on the settled page instead of failing the whole turn.
  let captured: Pick<BrowserPageSnapshot, "textExcerpt" | "elements" | "fieldState">;
  try {
    captured = await runSnapshot();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (!/destroyed|context/i.test(msg)) throw err;
    await settleBrowserPage(page, 1_000);
    captured = await runSnapshot();
  }

  return { url, title, ...captured };
}

/** Formats a snapshot into a tight, token-efficient prompt block for the LLM. */
export function formatSnapshotForLlm(snap: BrowserPageSnapshot): string {
  const lines = [
    `URL: ${snap.url}`,
    `Title: ${snap.title || "(untitled)"}`,
    `Interactive elements (${snap.elements.length}):`,
  ];
  for (const el of snap.elements) {
    const extras: string[] = [];
    if (el.type && el.type !== el.role) extras.push(`type=${el.type}`);
    if (el.value) extras.push(`val="${el.value}"`);
    if (el.href) extras.push(`href=${el.href}`);
    if (el.disabled) extras.push("disabled");
    lines.push(`[${el.ref}] ${el.role} "${el.name}"${extras.length ? ` (${extras.join(", ")})` : ""}`);
  }
  if (snap.textExcerpt) {
    lines.push("", "Visible page text excerpt:", snap.textExcerpt.slice(0, 2_000));
  }
  return lines.join("\n");
}

export async function openPageUrl(entry: PooledBrowser, rawUrl: string): Promise<void> {
  const safeUrl = await validateBrowserUrl(rawUrl);
  // Before navigating: a page can load and still exceed the timeout, and input
  // aimed at the previous view must not reach it.
  entry.pageId = randomUUID();
  try {
    await entry.page.goto(safeUrl, { waitUntil: "domcontentloaded", timeout: NAV_TIMEOUT_MS });
  } catch (err) {
    await stopLoading(entry.page);
    throw err;
  }
}

/** A timed-out navigation keeps running and could replace the page after its screenshot was taken. */
async function stopLoading(page: PwPage): Promise<void> {
  try {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Page.stopLoading");
    await cdp.detach();
  } catch {
    // Browser already gone: nothing left to stop.
  }
}

/** Refs are injected at snapshot time and die on navigation/DOM changes.
 * Only report "stale" when the ref is genuinely gone from the page — a
 * blocked click or a slow element keeps its real error so the agent can
 * react to the actual cause (dismiss overlay, wait, etc.). */
function staleRefError(ref: string, action: string): Error {
  return new Error(
    `Element ${ref} no longer exists (${action} failed) — the page navigated or changed since the last snapshot. Take a fresh browser_snapshot and retry with the new refs.`,
  );
}

export async function clickElementRef(page: PwPage, ref: string): Promise<void> {
  const cleanRef = ref.replace(/^\[|\]$/g, "").trim();
  if (!/^e\d+$/.test(cleanRef)) throw new Error(`Invalid element ref: ${ref}`);
  await settleBrowserPage(page);
  const loc = page.locator(`[data-jarvis-ref="${cleanRef}"]`).first();
  if ((await loc.count().catch(() => 0)) === 0) throw staleRefError(cleanRef, "click");
  await loc.scrollIntoViewIfNeeded({ timeout: ACTION_TIMEOUT_MS }).catch(() => {});
  await loc.click({ timeout: ACTION_TIMEOUT_MS });
}

export async function typeElementRef(page: PwPage, ref: string, text: string, submit?: boolean): Promise<void> {
  const cleanRef = ref.replace(/^\[|\]$/g, "").trim();
  if (!/^e\d+$/.test(cleanRef)) throw new Error(`Invalid element ref: ${ref}`);
  await settleBrowserPage(page);
  const loc = page.locator(`[data-jarvis-ref="${cleanRef}"]`).first();
  if ((await loc.count().catch(() => 0)) === 0) throw staleRefError(cleanRef, "fill");
  await loc.scrollIntoViewIfNeeded({ timeout: ACTION_TIMEOUT_MS }).catch(() => {});
  await loc.fill(text, { timeout: ACTION_TIMEOUT_MS });
  if (submit) await page.keyboard.press("Enter");
}

export async function selectElementRef(page: PwPage, ref: string, value: string): Promise<void> {
  const cleanRef = ref.replace(/^\[|\]$/g, "").trim();
  if (!/^e\d+$/.test(cleanRef)) throw new Error(`Invalid element ref: ${ref}`);
  await settleBrowserPage(page);
  const loc = page.locator(`[data-jarvis-ref="${cleanRef}"]`).first();
  if ((await loc.count().catch(() => 0)) === 0) throw staleRefError(cleanRef, "select");
  await loc.selectOption(value, { timeout: ACTION_TIMEOUT_MS });
}

export async function scrollPage(page: PwPage, direction: "down" | "up" | "top" | "bottom", amount = 540): Promise<void> {
  const clamped = Math.max(100, Math.min(2000, amount));
  if (direction === "top") {
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  } else if (direction === "bottom") {
    await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: "instant" }));
  } else {
    await page.mouse.wheel(0, direction === "down" ? clamped : -clamped);
  }
}

export function clampViewportPoint(x: number, y: number): { x: number; y: number } {
  return {
    x: Math.round(Math.max(0, Math.min(VIEWPORT_WIDTH - 1, x))),
    y: Math.round(Math.max(0, Math.min(VIEWPORT_HEIGHT - 1, y))),
  };
}
