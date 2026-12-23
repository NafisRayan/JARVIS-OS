import type {
  CodingApprovalMode,
  CodingRuntime,
  CodingStreamEvent,
} from "@/lib/coding-agent";

export type WorkspaceSummary = {
  id: number;
  name: string;
  sandboxName: string;
  sandboxId: string | null;
  snapshotId: string | null;
  runtime: string;
  status: "idle" | "running" | "stopped" | "error" | "waiting-approval";
  approvalMode: CodingApprovalMode;
  runtimeMode: "sandbox" | "host";
  previewPort: number;
  previewUrl: string | null;
  lastError: string | null;
  pendingApproval?: { approvalId: string; toolCallId: string; name: string; input: unknown }[] | null;
  updatedAt: string;
};

export type MessageRow = {
  id: number | string;
  role: "user" | "assistant" | "system";
  content: string;
  events?: CodingStreamEvent[] | null;
  createdAt?: string;
};

export type EngineStatus = {
  sandboxConfigured: boolean;
  sandboxMessage: string | null;
  providerConfigured: boolean;
  providerName: string;
  model: string;
};

export type TerminalEntry = {
  id: string;
  command: string;
  output: string;
  exitCode?: number;
  isError?: boolean;
};

export type InspectorTab = "terminal" | "files" | "diff" | "preview";
export type MobilePane = "chat" | InspectorTab;
export type RuntimeMode = WorkspaceSummary["runtimeMode"];
export type WorkspaceDraft = { name: string; runtime: CodingRuntime; port: number };
