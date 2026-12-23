import { describe, expect, it } from "vitest";
import { classifyBrowserActionRisk } from "@/lib/browser-agent";
import {
  clampViewportPoint,
  formatSnapshotForLlm,
  getBrowserRuntimeStatus,
  validateBrowserUrl,
  VIEWPORT_HEIGHT,
  VIEWPORT_WIDTH,
  type BrowserPageSnapshot,
} from "@/lib/browser-runtime";
import { parseView } from "@/components/os/hooks/useOsView";

const sampleSnapshot: BrowserPageSnapshot = {
  url: "https://shop.example.com/cart",
  title: "Checkout",
  textExcerpt: "Your cart has 1 item.",
  elements: [
    { ref: "e1", role: "link", name: "Continue shopping", tag: "a", href: "https://shop.example.com" },
    { ref: "e2", role: "button", name: "Place Order", tag: "button", type: "submit" },
    { ref: "e3", role: "password", name: "Account Password", tag: "input", type: "password" },
    { ref: "e4", role: "textbox", name: "Search catalog", tag: "input", type: "text" },
  ],
};

describe("Agent Browser security & approval policies", () => {
  it("blocks SSRF internal hosts and dangerous schemes in validateBrowserUrl", async () => {
    await expect(validateBrowserUrl("http://127.0.0.1:3000")).rejects.toThrow(/blocked/i);
    await expect(validateBrowserUrl("http://localhost:8080/admin")).rejects.toThrow(/blocked/i);
    await expect(validateBrowserUrl("http://169.254.169.254/latest/meta-data/")).rejects.toThrow(/blocked/i);
    await expect(validateBrowserUrl("file:///etc/passwd")).rejects.toThrow(/blocked/i);
    await expect(validateBrowserUrl("javascript:alert(1)")).rejects.toThrow(/blocked/i);
    await expect(validateBrowserUrl("   ")).rejects.toThrow(/empty/i);
  });

  it("classifies Safe mode: auto-allows reads/harmless clicks, pauses on risky submit/password actions", () => {
    expect(classifyBrowserActionRisk("safe", "browser_snapshot", {}, sampleSnapshot).requiresApproval).toBe(false);
    expect(classifyBrowserActionRisk("safe", "browser_click", { ref: "e1" }, sampleSnapshot).requiresApproval).toBe(false);
    expect(classifyBrowserActionRisk("safe", "browser_click", { ref: "e2" }, sampleSnapshot).requiresApproval).toBe(true);
    expect(
      classifyBrowserActionRisk("safe", "browser_type", { ref: "e3", text: "secret" }, sampleSnapshot).requiresApproval,
    ).toBe(true);
    expect(
      classifyBrowserActionRisk("safe", "browser_type", { ref: "e4", text: "shoes", submit: false }, sampleSnapshot)
        .requiresApproval,
    ).toBe(false);
    expect(
      classifyBrowserActionRisk("safe", "browser_type", { ref: "e4", text: "shoes", submit: true }, sampleSnapshot)
        .requiresApproval,
    ).toBe(true);
  });

  it("classifies Strict mode: gates every mutating/navigation call but allows read-only snapshots/scroll", () => {
    expect(classifyBrowserActionRisk("strict", "browser_snapshot", {}, sampleSnapshot).requiresApproval).toBe(false);
    expect(classifyBrowserActionRisk("strict", "browser_scroll", { direction: "down" }, sampleSnapshot).requiresApproval).toBe(false);
    expect(classifyBrowserActionRisk("strict", "browser_open", { url: "https://example.com" }, sampleSnapshot).requiresApproval).toBe(true);
    expect(classifyBrowserActionRisk("strict", "browser_click", { ref: "e1" }, sampleSnapshot).requiresApproval).toBe(true);
  });

  it("classifies Auto mode: allows non-SSRF tool calls automatically", () => {
    expect(classifyBrowserActionRisk("auto", "browser_click", { ref: "e2" }, sampleSnapshot).requiresApproval).toBe(false);
    expect(classifyBrowserActionRisk("auto", "browser_type", { ref: "e3", text: "x" }, sampleSnapshot).requiresApproval).toBe(false);
  });

  it("formats compact ARIA snapshots with [eN] refs", () => {
    const text = formatSnapshotForLlm(sampleSnapshot);
    expect(text).toContain("URL: https://shop.example.com/cart");
    expect(text).toContain('[e2] button "Place Order"');
    expect(text).toContain("Visible page text excerpt:");
  });

  it("clamps manual viewport click coordinates inside 1280x720 bounds", () => {
    expect(clampViewportPoint(-20, 9999)).toEqual({ x: 0, y: VIEWPORT_HEIGHT - 1 });
    expect(clampViewportPoint(5000, 360.4)).toEqual({ x: VIEWPORT_WIDTH - 1, y: 360 });
  });

  it("detects recommended runtime mode from cloud WS env", () => {
    expect(getBrowserRuntimeStatus({ BROWSER_WS_URL: "wss://connect.browserbase.com" })).toMatchObject({
      cloudConfigured: true,
      recommendedMode: "cloud",
    });
    expect(getBrowserRuntimeStatus({})).toMatchObject({
      cloudConfigured: false,
      recommendedMode: "host",
    });
  });

  it("parses #/browser hash route in useOsView", () => {
    expect(parseView("#/browser")).toBe("browser");
  });

  it("safe mode gates Enter presses and cross-origin opens carrying query data", () => {
    const risk = (tool: string, input: Record<string, unknown>) =>
      classifyBrowserActionRisk("safe", tool, input, { ...sampleSnapshot, url: "https://shop.example/cart" }).requiresApproval;
    expect(risk("browser_press", { key: "Enter" })).toBe(true);
    expect(risk("browser_press", { key: "Control+Enter" })).toBe(true);
    expect(risk("browser_press", { key: "Escape" })).toBe(false);
    expect(risk("browser_open", { url: "https://evil.example/?d=secret" })).toBe(true);
    expect(risk("browser_open", { url: "https://evil.example/" })).toBe(false);
    expect(risk("browser_open", { url: "https://shop.example/search?q=shoes" })).toBe(false);
  });
});
