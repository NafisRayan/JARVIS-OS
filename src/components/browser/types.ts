import type { BrowserPendingAction } from "@/db/schema";

export type RuntimeMode = "host" | "cloud";
export type ApprovalMode = "safe" | "auto" | "strict";

export type SessionSummary = {
  id: number;
  name: string;
  runtimeMode: RuntimeMode;
  approvalMode: ApprovalMode;
  status: "idle" | "running" | "waiting-approval" | "waiting-human" | "stopped" | "error";
  currentUrl: string | null;
  pageTitle: string | null;
  lastScreenshot: string | null;
  /** Id of the `lastScreenshot` view, sent back with manual input. */
  screenshotPageId: string | null;
  pendingAction: BrowserPendingAction | null;
  lastError: string | null;
  updatedAt: string;
};

export type BrowserMsg = {
  id: number | string;
  role: "user" | "assistant" | "system";
  content: string;
};

export type RuntimeStatus = {
  cloudConfigured: boolean;
  hostChromeDetected: boolean;
  recommendedMode: RuntimeMode;
  providerConfigured: boolean;
  providerName: string;
  model: string;
};
