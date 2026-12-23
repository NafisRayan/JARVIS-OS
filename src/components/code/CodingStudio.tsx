"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Check,
  Code2,
  ExternalLink,
  FileCode2,
  FolderOpen,
  GitCompare,
  Menu,
  Play,
  Plus,
  RefreshCw,
  Send,
  Shield,
  Square,
  Terminal,
  Trash2,
  X,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import type { Kit } from "@/components/chat/parity/kit";
import * as osKit from "@/components/os/settings/fields";
import * as basicKit from "@/components/basic/settings/fields";
import type {
  CodingApprovalMode,
  CodingPendingApproval,
  CodingRuntime,
  CodingStreamEvent,
  CodingThinkingLevel,
} from "@/lib/coding-agent";

type WorkspaceSummary = {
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

type MessageRow = {
  id: number | string;
  role: "user" | "assistant" | "system";
  content: string;
  events?: CodingStreamEvent[] | null;
  createdAt?: string;
};

type EngineStatus = {
  sandboxConfigured: boolean;
  sandboxMessage: string | null;
  providerConfigured: boolean;
  providerName: string;
  model: string;
};

type TerminalEntry = {
  id: string;
  command: string;
  output: string;
  exitCode?: number;
  isError?: boolean;
};

type InspectorTab = "terminal" | "files" | "diff" | "preview";
type MobilePane = "chat" | InspectorTab;

const STARTER_PROMPTS = [
  "Scaffold a clean Next.js + Tailwind app with a dashboard and run tests",
  "Inspect the project files, fix any TypeScript or lint errors, and verify build",
  "Create a REST API with validation and unit tests, then run the test suite",
];

export default function CodingStudio({
  theme = "os",
  active = true,
  backHref,
}: {
  theme?: "os" | "basic";
  active?: boolean;
  backHref?: string;
}) {
  const isOs = theme === "os";
  const kit: Kit = isOs ? osKit : basicKit;

  const [status, setStatus] = useState<EngineStatus | null>(null);
  const [workspaces, setWorkspaces] = useState<WorkspaceSummary[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [messages, setMessages] = useState<MessageRow[]>([]);
  const [loadingWorkspaces, setLoadingWorkspaces] = useState(true);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [newRuntime, setNewRuntime] = useState<CodingRuntime>("node24");
  const [newPort, setNewPort] = useState(3000);

  const [prompt, setPrompt] = useState("");
  const [approvalMode, setApprovalMode] = useState<CodingApprovalMode>("safe");
  const [runtimeMode, setRuntimeMode] = useState<"sandbox" | "host">("sandbox");
  const [thinkingLevel, setThinkingLevel] = useState<CodingThinkingLevel>("medium");
  const [streaming, setStreaming] = useState(false);
  const streamingRef = useRef(false);
  const [pendingApprovals, setPendingApprovals] = useState<CodingPendingApproval[]>([]);
  const [liveStatus, setLiveStatus] = useState<string | null>(null);
  const [liveReasoning, setLiveReasoning] = useState("");
  const [liveEvents, setLiveEvents] = useState<CodingStreamEvent[]>([]);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const msgSeqRef = useRef(0);

  const [inspectorTab, setInspectorTab] = useState<InspectorTab>("terminal");
  const [mobilePane, setMobilePane] = useState<MobilePane>("chat");

  // Terminal state
  const [terminalLogs, setTerminalLogs] = useState<TerminalEntry[]>([]);
  const [cmdInput, setCmdInput] = useState("");
  const [runningCmd, setRunningCmd] = useState(false);

  // Files & Diff state
  const [files, setFiles] = useState<string[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [selectedFile, setSelectedFile] = useState<{ path: string; content: string } | null>(null);
  const [diffData, setDiffData] = useState<{ status: string; diff: string } | null>(null);
  const [loadingDiff, setLoadingDiff] = useState(false);

  // Preview state
  const [previewPortInput, setPreviewPortInput] = useState("3000");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const selectedWorkspace = useMemo(
    () => workspaces.find((w) => w.id === selectedId) ?? null,
    [workspaces, selectedId],
  );

  const loadBootstrap = useCallback(async () => {
    try {
      const [statusRes, wsRes] = await Promise.all([
        fetch("/api/code", { cache: "no-store" }),
        fetch("/api/code/workspaces", { cache: "no-store" }),
      ]);
      if (statusRes.ok) {
        setStatus((await statusRes.json()) as EngineStatus);
      }
      if (wsRes.ok) {
        const data = (await wsRes.json()) as { workspaces: WorkspaceSummary[] };
        setWorkspaces(data.workspaces);
        setSelectedId((prev) => prev ?? data.workspaces[0]?.id ?? null);
      }
    } catch {
      setError("Could not reach the coding workspace API.");
    } finally {
      setLoadingWorkspaces(false);
    }
  }, []);

  const loadWorkspaceDetail = useCallback(async (id: number) => {
    // Never clobber an in-flight turn's optimistic messages (the selectedId
    // effect fires right after handleSendPrompt auto-selects a fresh
    // workspace); the detail is reloaded when the stream settles.
    if (streamingRef.current) return;
    try {
      const res = await fetch(`/api/code/workspaces?id=${id}`, { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { workspace: WorkspaceSummary; messages: MessageRow[] };
      setMessages(data.messages);
      setPendingApprovals(data.workspace.status === "waiting-approval" ? (data.workspace.pendingApproval ?? []) : []);
      setApprovalMode(data.workspace.approvalMode);
      setRuntimeMode(data.workspace.runtimeMode);
      setPreviewPortInput(String(data.workspace.previewPort || 3000));
      setPreviewUrl(data.workspace.previewUrl);
      const logs: TerminalEntry[] = [];
      for (const m of data.messages) {
        if (Array.isArray(m.events)) {
          for (const ev of m.events) {
            if (ev.type === "terminal") {
              logs.push({
                id: `${m.id}-${logs.length}`,
                command: ev.command,
                output: ev.output,
                exitCode: ev.exitCode,
                isError: ev.isError,
              });
            }
          }
        }
      }
      setTerminalLogs(logs);
    } catch {
      // ignore transient errors
    }
  }, []);

  const selectWorkspace = useCallback((id: number | null) => {
    setSelectedId(id);
    setSelectedFile(null);
    setFiles([]);
    setDiffData(null);
    setError(null);
    if (id === null) {
      setMessages([]);
      setTerminalLogs([]);
      setPreviewUrl(null);
      // Stale "host" here would silently route the next created workspace
      // onto this machine (fs + child_process) without an explicit choice.
      setRuntimeMode("sandbox");
    }
  }, []);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    void (async () => {
      if (!cancelled) await loadBootstrap();
    })();
    return () => {
      cancelled = true;
    };
  }, [active, loadBootstrap]);

  useEffect(() => {
    if (selectedId === null) return;
    let cancelled = false;
    void (async () => {
      if (!cancelled) await loadWorkspaceDetail(selectedId);
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedId, loadWorkspaceDetail]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, liveEvents.length, streaming]);

  const handleCreateWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    setError(null);
    const res = await fetch("/api/code/workspaces", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: trimmed,
        runtime: newRuntime,
        approvalMode,
        previewPort: newPort,
        runtimeMode,
      }),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      setError(data.error ?? "Failed to create workspace.");
      return;
    }
    const { workspace } = (await res.json()) as { workspace: WorkspaceSummary };
    setWorkspaces((prev) => [workspace, ...prev]);
    selectWorkspace(workspace.id);
    setNewName("");
    setCreating(false);
    setDrawerOpen(false);
  };

  const handleDeleteWorkspace = async (id: number) => {
    const res = await fetch(`/api/code/workspaces?id=${id}`, { method: "DELETE" });
    if (!res.ok) return;
    setWorkspaces((prev) => {
      const next = prev.filter((w) => w.id !== id);
      if (selectedId === id) selectWorkspace(next[0]?.id ?? null);
      return next;
    });
  };

  const runAction = useCallback(
    async <T,>(actionPayload: Record<string, unknown>): Promise<T | null> => {
      if (!selectedId) return null;
      setError(null);
      const res = await fetch(`/api/code/workspaces/${selectedId}/actions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(actionPayload),
      });
      const data = (await res.json().catch(() => ({}))) as T & { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Sandbox action failed.");
        return null;
      }
      return data;
    },
    [selectedId],
  );

  const handleRefreshFiles = useCallback(async () => {
    setLoadingFiles(true);
    const data = await runAction<{ files: string[] }>({ action: "files" });
    if (data?.files) setFiles(data.files);
    setLoadingFiles(false);
  }, [runAction]);

  const handleReadFile = useCallback(
    async (path: string) => {
      const data = await runAction<{ path: string; content: string }>({ action: "read", path });
      if (data) setSelectedFile(data);
    },
    [runAction],
  );

  const handleRefreshDiff = useCallback(async () => {
    setLoadingDiff(true);
    const data = await runAction<{ status: string; diff: string }>({ action: "diff" });
    if (data) setDiffData(data);
    setLoadingDiff(false);
  }, [runAction]);

  const handleRunCommand = async (e: React.FormEvent) => {
    e.preventDefault();
    const cmd = cmdInput.trim();
    if (!cmd || runningCmd) return;
    setRunningCmd(true);
    setCmdInput("");
    const data = await runAction<{ stdout: string; stderr: string; exitCode: number }>({
      action: "command",
      command: cmd,
    });
    if (data) {
      const combined = [data.stdout, data.stderr].filter(Boolean).join("\n");
      setTerminalLogs((prev) => [
        ...prev,
        {
          id: `cmd-${++msgSeqRef.current}`,
          command: cmd,
          output: combined || "(no output)",
          exitCode: data.exitCode,
          isError: data.exitCode !== 0,
        },
      ]);
    }
    setRunningCmd(false);
  };

  const handleRefreshPreview = async () => {
    const port = Number(previewPortInput);
    if (!Number.isInteger(port) || port < 1024 || port > 65535) {
      setError("Preview port must be between 1024 and 65535.");
      return;
    }
    const data = await runAction<{ url: string; port: number }>({ action: "preview", port });
    if (data?.url) {
      setPreviewUrl(data.url);
      setWorkspaces((prev) =>
        prev.map((w) => (w.id === selectedId ? { ...w, previewUrl: data.url, previewPort: data.port } : w)),
      );
    }
  };

  const handleStopSandbox = async () => {
    if (streamingRef.current) return;
    const data = await runAction<{ stopped: boolean; snapshotId: string | null }>({ action: "stop" });
    if (data?.stopped) {
      setWorkspaces((prev) =>
        prev.map((w) => (w.id === selectedId ? { ...w, status: "stopped", snapshotId: data.snapshotId } : w)),
      );
      setLiveStatus("Sandbox stopped & snapshotted.");
    }
  };

  const handleSendPrompt = async (overridePrompt?: string) => {
    const text = (overridePrompt ?? prompt).trim();
    if (!text || streaming) return;

    let targetId = selectedId;
    if (!targetId) {
      const createRes = await fetch("/api/code/workspaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: text.slice(0, 36),
          runtime: "node24",
          approvalMode,
          previewPort: 3000,
        }),
      });
      if (!createRes.ok) {
        setError("Create a workspace first.");
        return;
      }
      const { workspace } = (await createRes.json()) as { workspace: WorkspaceSummary };
      setWorkspaces((prev) => [workspace, ...prev]);
      selectWorkspace(workspace.id);
      targetId = workspace.id;
    }

    setPrompt("");
    setError(null);
    setStreaming(true);
    // Arm before selectWorkspace's [selectedId] effect can fire a detail
    // load — the guard there must see this turn as in-flight or it clobbers
    // the optimistic messages appended below.
    streamingRef.current = true;
    setLiveStatus("Connecting to Pi coding agent...");
    setLiveReasoning("");
    setLiveEvents([]);

    const userMsgId = `user-${++msgSeqRef.current}`;
    const tempAssistantId = `live-${++msgSeqRef.current}`;
    setMessages((prev) => [
      ...prev,
      { id: userMsgId, role: "user", content: text },
      { id: tempAssistantId, role: "assistant", content: "" },
    ]);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await fetch("/api/code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: targetId,
          prompt: text,
          approvalMode,
          thinkingLevel,
        }),
        signal: controller.signal,
      });

      if (!res.ok || !res.body) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? `Request failed (${res.status})`);
      }

      await consumeTurnStream(res.body, tempAssistantId);
    } catch (err) {
      if ((err as { name?: string })?.name !== "AbortError") {
        setError(err instanceof Error ? err.message : "Coding stream interrupted.");
      }
    } finally {
      setStreaming(false);
      streamingRef.current = false;
      setLiveStatus(null);
      abortRef.current = null;
      // Refresh the persisted transcript/logs once the turn settles. After a
      // suspension this also restores the pending approval cards from the DB.
      void loadWorkspaceDetail(targetId);
    }
  };

  /** Switches the workspace execution substrate (Sandbox ⇄ Host) server-side
   * and locally. Blocked mid-stream. */
  const setWorkspaceRuntimeMode = async (mode: "sandbox" | "host") => {
    if (!selectedId || streamingRef.current || selectedWorkspace?.runtimeMode === mode) return;
    const res = await fetch("/api/code/workspaces", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: selectedId, runtimeMode: mode }),
    });
    if (!res.ok) {
      setError("Failed to switch runtime mode.");
      return;
    }
    const { workspace } = (await res.json()) as { workspace: WorkspaceSummary };
    setWorkspaces((prev) => prev.map((w) => (w.id === workspace.id ? { ...w, runtimeMode: workspace.runtimeMode } : w)));
    setRuntimeMode(workspace.runtimeMode);
  };

  /** Reads one NDJSON turn stream body (POST /api/code or /api/code/approve)
   * and folds its events into the live view. */
  const consumeTurnStream = async (body: ReadableStream<Uint8Array>, tempAssistantId: string) => {
    {
      const reader = body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          let ev: CodingStreamEvent;
          try {
            ev = JSON.parse(trimmed) as CodingStreamEvent;
          } catch {
            continue;
          }

          if (ev.type === "status") {
            setLiveStatus(ev.status);
            if (ev.previewUrl) setPreviewUrl(ev.previewUrl);
          } else if (ev.type === "text-delta") {
            const delta = ev.delta;
            setMessages((prev) =>
              prev.map((m) => (m.id === tempAssistantId ? { ...m, content: m.content + delta } : m)),
            );
          } else if (ev.type === "reasoning-delta") {
            setLiveReasoning((r) => r + ev.delta);
          } else if (ev.type === "tool-call" || ev.type === "tool-result" || ev.type === "file-change") {
            setLiveEvents((prev) => [...prev, ev]);
          } else if (ev.type === "terminal") {
            setLiveEvents((prev) => [...prev, ev]);
            setTerminalLogs((prev) => [
              ...prev,
              {
                id: `term-${++msgSeqRef.current}`,
                command: ev.command,
                output: ev.output,
                exitCode: ev.exitCode,
                isError: ev.isError,
              },
            ]);
          } else if (ev.type === "approval-request") {
            setPendingApprovals((prev) => [
              ...prev,
              { approvalId: ev.id, toolCallId: ev.toolCallId, name: ev.name, input: ev.input },
            ]);
          } else if (ev.type === "preview") {
            setPreviewUrl(ev.url);
          } else if (ev.type === "error") {
            setError(ev.message);
          } else if (ev.type === "done") {
            setLiveStatus(null);
            if (ev.previewUrl) setPreviewUrl(ev.previewUrl);
            setPendingApprovals(ev.pendingApproval ?? []);
            setWorkspaces((prev) =>
              prev.map((w) =>
                w.id === ev.workspaceId
                  ? {
                      ...w,
                      status: ev.pendingApproval?.length ? "waiting-approval" : "running",
                      sandboxId: ev.sandboxId ?? w.sandboxId,
                      previewUrl: ev.previewUrl ?? w.previewUrl,
                    }
                  : w,
              ),
            );
          }
        }
      }
    }
  };

  // Theme tokens aligned with OS (/os) and Basic (/basic) design systems
  const shellBg = isOs ? "bg-os-bg text-os-bright font-os-sans" : "bg-background text-foreground";
  const railBg = isOs ? "bg-os-bg border-os-hairline" : "bg-surface border-border";
  const mutedText = isOs ? "text-os-grey-2" : "text-muted";
  const subtleBtn = isOs
    ? "border border-os-hairline text-os-soft font-os-mono tracking-[0.06em] hover:border-os-bright hover:text-os-bright"
    : "border border-border text-foreground hover:bg-surface-hover";

  const statusColor = (st: WorkspaceSummary["status"]) => {
    if (st === "running") return "bg-emerald-400";
    if (st === "waiting-approval") return "bg-sky-400";
    if (st === "error") return "bg-red-400";
    if (st === "stopped") return "bg-amber-400";
    return "bg-zinc-500";
  };

  /** Records a user decision on a suspended strict-mode approval and streams
   * the resumed turn into the same live view. */
  const respondToApproval = async (approvalId: string, approved: boolean) => {
    if (!selectedId || streamingRef.current) return;
    setError(null);
    setPendingApprovals((prev) => prev.filter((p) => p.approvalId !== approvalId));
    setStreaming(true);
    streamingRef.current = true;
    setLiveStatus("Recording approval and resuming the agent...");
    setLiveReasoning("");
    setLiveEvents([]);
    const tempAssistantId = `live-${++msgSeqRef.current}`;
    setMessages((prev) => [...prev, { id: tempAssistantId, role: "assistant", content: "" }]);
    abortRef.current = new AbortController();
    try {
      const res = await fetch("/api/code/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: selectedId,
          approvalId,
          approved,
          thinkingLevel,
        }),
        signal: abortRef.current.signal,
      });
      if (!res.ok || !res.body) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? `Request failed (${res.status})`);
      }
      await consumeTurnStream(res.body, tempAssistantId);
    } catch (err) {
      if ((err as { name?: string })?.name !== "AbortError") {
        setError(err instanceof Error ? err.message : "Approval resume failed.");
      }
    } finally {
      setStreaming(false);
      streamingRef.current = false;
      setLiveStatus(null);
      abortRef.current = null;
      // Re-fetch the persisted detail: restores the approval card if the
      // resume failed (it was removed optimistically) and refreshes logs.
      if (selectedId) void loadWorkspaceDetail(selectedId);
    }
  };

  const renderWorkspaceList = () => (
    <div className="flex h-full min-h-0 flex-col">
      <div className={cn("border-b px-3.5 py-3", isOs ? "border-os-hairline" : "border-border")}>
        <kit.Pill
          variant={isOs ? "secondary" : "primary"}
          onClick={() => setCreating((v) => !v)}
          className="w-full"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>{isOs ? "NEW WORKSPACE" : "New workspace"}</span>
        </kit.Pill>
      </div>

      {creating && (
        <form onSubmit={handleCreateWorkspace} className={cn("space-y-2 border-b p-3", isOs ? "border-os-hairline" : "border-border")}>
          <kit.TextInput
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Workspace name (e.g. SaaS App)"
            maxLength={80}
            required
            className="px-3 py-2 text-xs sm:text-xs"
          />
          <div className="grid grid-cols-2 gap-2">
            <kit.Select
              value={newRuntime}
              onChange={(e) => setNewRuntime(e.target.value as CodingRuntime)}
              aria-label="Runtime"
              className="px-2.5 py-1.5 text-xs sm:text-xs"
            >
              <option value="node24">Node 24</option>
              <option value="node22">Node 22</option>
              <option value="python3.13">Python 3.13</option>
            </kit.Select>
            <kit.TextInput
              type="number"
              value={newPort}
              onChange={(e) => setNewPort(Number(e.target.value) || 3000)}
              min={1024}
              max={65535}
              aria-label="Preview port"
              className="px-2.5 py-1.5 text-xs sm:text-xs"
            />
          </div>
          <div className="flex gap-2">
            <kit.Pill type="submit" variant="primary" className="min-h-8 flex-1 py-1.5">
              Create
            </kit.Pill>
            <kit.Pill variant="secondary" onClick={() => setCreating(false)} className="min-h-8 py-1.5">
              Cancel
            </kit.Pill>
          </div>
        </form>
      )}

      <div className="flex-1 overflow-y-auto p-2 space-y-1 os-scrollbar">
        {loadingWorkspaces ? (
          <p className={cn("px-2 py-4 text-xs", mutedText)}>Loading workspaces...</p>
        ) : workspaces.length === 0 ? (
          <p className={cn("px-2 py-4 text-xs", mutedText)}>
            No workspaces yet. Create one or send a prompt to auto-create one.
          </p>
        ) : (
          workspaces.map((ws) => {
            const isSelected = ws.id === selectedId;
            return (
              <div
                key={ws.id}
                className={cn(
                  "group flex items-center gap-2 rounded-xl px-2.5 py-2 transition",
                  isSelected
                    ? isOs
                      ? "bg-os-bright/10 text-os-bright ring-1 ring-os-hairline"
                      : "bg-accent-deep/20 text-foreground ring-1 ring-accent/40"
                    : isOs
                      ? "hover:bg-os-bright/[0.05] text-os-soft"
                      : "hover:bg-surface-hover text-foreground",
                )}
              >
                <Button
                  variant="bare"
                  size="none"
                  type="button"
                  onClick={() => {
                    selectWorkspace(ws.id);
                    setDrawerOpen(false);
                  }}
                  className="flex min-w-0 flex-1 items-center gap-2 text-left"
                >
                  <span className={cn("h-2 w-2 shrink-0 rounded-full", statusColor(ws.status))} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-medium">{ws.name}</div>
                    <div className={cn("truncate text-[10px]", mutedText)}>
                      {ws.runtime} · :{ws.previewPort}
                    </div>
                  </div>
                </Button>
                <Button
                  variant="bare"
                  size="none"
                  type="button"
                  onClick={() => handleDeleteWorkspace(ws.id)}
                  aria-label={`Delete ${ws.name}`}
                  className={cn(
                    "shrink-0 rounded-md p-1 opacity-60 transition-opacity hover:opacity-100",
                    mutedText,
                  )}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            );
          })
        )}
      </div>

      {status && (
        <div className={cn("border-t px-3 py-2.5 text-[11px] space-y-1", isOs ? "border-os-hairline" : "border-border", mutedText)}>
          <div className="flex items-center justify-between gap-2">
            <span>Pi Sandbox</span>
            <span className={cn("inline-flex items-center gap-1.5 font-medium", status.sandboxConfigured ? "text-emerald-400" : "text-amber-400")}>
              <span className={cn("h-1.5 w-1.5 rounded-full", status.sandboxConfigured ? "bg-emerald-400" : "bg-amber-400")} />
              {status.sandboxConfigured ? "Ready" : "Not configured"}
            </span>
          </div>
          <div className="truncate text-[10px]">Model: {status.model || "Not set"}</div>
        </div>
      )}
    </div>
  );

  const renderInspector = (tab: InspectorTab) => {
    if (tab === "terminal") {
      return (
        <div className="flex h-full min-h-0 flex-col">
          <div className="flex-1 overflow-y-auto p-3 font-mono text-xs space-y-3 os-scrollbar">
            {terminalLogs.length === 0 ? (
              <p className={mutedText}>
                Terminal output from Pi&apos;s bash tool and your manual commands appears here.
              </p>
            ) : (
              terminalLogs.map((entry) => (
                <div
                  key={entry.id}
                  className={cn("rounded-lg border p-2.5", isOs ? "border-os-hairline bg-os-field" : "border-border bg-background/60")}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                    <span className="truncate text-emerald-400">$ {entry.command}</span>
                    {entry.exitCode !== undefined && (
                      <span className={entry.isError ? "text-red-400" : mutedText}>exit {entry.exitCode}</span>
                    )}
                  </div>
                  <pre className="mt-1.5 max-h-64 overflow-auto whitespace-pre-wrap break-words text-[11px] leading-relaxed">
                    {entry.output}
                  </pre>
                </div>
              ))
            )}
          </div>
          <form
            onSubmit={handleRunCommand}
            className={cn("flex items-center gap-2 border-t p-2.5", isOs ? "border-os-hairline" : "border-border")}
          >
            <span className="font-mono text-xs text-emerald-400">$</span>
            <kit.TextInput
              type="text"
              value={cmdInput}
              onChange={(e) => setCmdInput(e.target.value)}
              disabled={!selectedId || runningCmd}
              placeholder="Run command in sandbox (e.g. npm test)..."
              className="min-w-0 flex-1 py-2 font-mono text-xs sm:text-xs"
            />
            <kit.Pill
              type="submit"
              variant="primary"
              disabled={!selectedId || runningCmd || !cmdInput.trim()}
              className="min-h-9 px-3.5"
            >
              <Play className="h-3.5 w-3.5" />
              Run
            </kit.Pill>
          </form>
        </div>
      );
    }

    if (tab === "files") {
      return (
        <div className="flex h-full min-h-0 flex-col">
          <div className={cn("flex items-center justify-between border-b px-3 py-2", isOs ? "border-os-hairline" : "border-border")}>
            <span className="text-xs font-medium">Sandbox Files</span>
            <kit.Pill variant="secondary" onClick={handleRefreshFiles} disabled={!selectedId || loadingFiles} className="min-h-8 px-3 py-1">
              <RefreshCw className={cn("h-3 w-3", loadingFiles && "animate-spin")} />
              Refresh
            </kit.Pill>
          </div>
          <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[200px_1fr]">
            <div className={cn("overflow-y-auto border-b p-2 space-y-0.5 md:border-r md:border-b-0 os-scrollbar", isOs ? "border-os-hairline" : "border-border")}>
              {files.length === 0 ? (
                <p className={cn("p-2 text-xs", mutedText)}>Click Refresh to load files from the sandbox.</p>
              ) : (
                files.map((f) => (
                  <Button
                    variant="bare"
                    size="none"
                    key={f}
                    type="button"
                    onClick={() => handleReadFile(f)}
                    className={cn(
                      "flex w-full items-center gap-1.5 truncate rounded-md px-2 py-1.5 text-left font-mono text-[11px]",
                      selectedFile?.path === f
                        ? isOs
                          ? "bg-os-bright text-os-ink"
                          : "bg-accent-deep/20 text-foreground"
                        : isOs
                          ? "hover:bg-os-tag text-os-soft"
                          : "hover:bg-surface-hover",
                    )}
                  >
                    <FileCode2 className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{f}</span>
                  </Button>
                ))
              )}
            </div>
            <div className="min-h-0 overflow-auto p-3 font-mono text-xs os-scrollbar">
              {selectedFile ? (
                <>
                  <div className={cn("mb-2 text-[11px] font-semibold", mutedText)}>{selectedFile.path}</div>
                  <pre className="whitespace-pre-wrap break-words leading-relaxed">{selectedFile.content}</pre>
                </>
              ) : (
                <p className={mutedText}>Select a file to inspect its contents.</p>
              )}
            </div>
          </div>
        </div>
      );
    }

    if (tab === "diff") {
      return (
        <div className="flex h-full min-h-0 flex-col">
          <div className={cn("flex items-center justify-between border-b px-3 py-2", isOs ? "border-os-hairline" : "border-border")}>
            <span className="text-xs font-medium">Git Changes &amp; Diff</span>
            <kit.Pill variant="secondary" onClick={handleRefreshDiff} disabled={!selectedId || loadingDiff} className="min-h-8 px-3 py-1">
              <RefreshCw className={cn("h-3 w-3", loadingDiff && "animate-spin")} />
              Refresh
            </kit.Pill>
          </div>
          <div className="flex-1 overflow-auto p-3 font-mono text-[11px] os-scrollbar">
            {!diffData ? (
              <p className={mutedText}>Click Refresh to inspect git status and modified file diffs.</p>
            ) : (
              <div className="space-y-3">
                {diffData.status && (
                  <pre className={cn("rounded-lg border p-2.5 whitespace-pre-wrap", isOs ? "border-os-hairline bg-os-field" : "border-border bg-background/60")}>
                    {diffData.status}
                  </pre>
                )}
                {diffData.diff ? (
                  <div className="space-y-0.5">
                    {diffData.diff.split("\n").map((line, i) => (
                      <div
                        key={i}
                        className={cn(
                          "whitespace-pre-wrap break-all px-1.5",
                          line.startsWith("+") && !line.startsWith("+++") && "bg-emerald-500/15 text-emerald-300",
                          line.startsWith("-") && !line.startsWith("---") && "bg-red-500/15 text-red-300",
                          line.startsWith("@@") && "text-sky-300",
                        )}
                      >
                        {line || " "}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className={mutedText}>No uncommitted diff output.</p>
                )}
              </div>
            )}
          </div>
        </div>
      );
    }

    // Preview tab
    return (
      <div className="flex h-full min-h-0 flex-col">
        <div className={cn("flex flex-wrap items-center gap-2 border-b p-2.5", isOs ? "border-os-hairline" : "border-border")}>
          <Label className={cn("gap-0 text-xs leading-4 font-normal select-text", mutedText)} htmlFor="preview-port">
            Port
          </Label>
          <kit.TextInput
            id="preview-port"
            type="number"
            value={previewPortInput}
            onChange={(e) => setPreviewPortInput(e.target.value)}
            min={1024}
            max={65535}
            className="!w-20 !py-1.5 px-2.5 text-xs sm:text-xs"
          />
          <kit.Pill variant="primary" onClick={handleRefreshPreview} disabled={!selectedId} className="min-h-8 px-3 py-1">
            Resolve URL
          </kit.Pill>
          {previewUrl && (
            <>
              <kit.Pill
                variant="secondary"
                onClick={() => {
                  void navigator.clipboard.writeText(previewUrl);
                  setCopiedUrl(true);
                  setTimeout(() => setCopiedUrl(false), 1500);
                }}
                className="min-h-8 px-3 py-1"
              >
                {copiedUrl ? <Check className="h-3 w-3 text-emerald-400" /> : null}
                {copiedUrl ? "Copied" : "Copy URL"}
              </kit.Pill>
              <a
                href={previewUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={cn("inline-flex h-8 items-center gap-1 rounded-full px-3 text-xs", subtleBtn)}
              >
                Open
                <ExternalLink className="h-3 w-3" />
              </a>
            </>
          )}
        </div>
        <div className="min-h-0 flex-1 bg-black/30">
          {previewUrl ? (
            <iframe
              src={previewUrl}
              title="Sandbox Live Preview"
              className="h-full w-full border-0 bg-white"
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
            />
          ) : (
            <div className={cn("flex h-full items-center justify-center p-6 text-center text-xs", mutedText)}>
              Start a dev server in the sandbox (for example on port 3000 or 5173), then click Resolve URL to preview it here.
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div
      className={cn(
        "flex h-[100dvh] w-full flex-col overflow-hidden",
        shellBg,
        isOs && "pt-[env(safe-area-inset-top)] pb-[calc(76px+env(safe-area-inset-bottom))] md:pb-0",
      )}
    >
      {/* Top Bar */}
      <header
        className={cn(
          "flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-3 py-2.5 sm:px-4",
          isOs ? "border-os-hairline bg-os-bg/90 md:min-h-[80px] md:pr-[330px]" : "border-border bg-background/95",
        )}
      >
        <div className="flex min-w-0 items-center gap-2">
          <kit.IconPill label="Open workspaces" onClick={() => setDrawerOpen(true)} className="size-9 lg:hidden">
            <Menu className="h-4 w-4" />
          </kit.IconPill>
          {backHref && (
            <Link
              href={backHref}
              className={cn("inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-medium", subtleBtn)}
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Chat</span>
            </Link>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className={cn("truncate text-sm font-semibold", isOs && "font-os-mono uppercase tracking-wider")}>
                {selectedWorkspace ? selectedWorkspace.name : "JARVIS Code Studio"}
              </h1>
              {selectedWorkspace && (
                <span className={cn("h-2 w-2 shrink-0 rounded-full", statusColor(selectedWorkspace.status))} />
              )}
            </div>
            <p className={cn("truncate text-[11px]", mutedText)}>
              Pi Coding Agent · {runtimeMode === "host" ? "Host machine" : "Vercel Sandbox"}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-1.5 sm:flex-nowrap sm:gap-2">
          {selectedWorkspace && (
            <div
              className={cn("flex items-center rounded-full border p-0.5", isOs ? "border-os-hairline" : "border-border")}
              title="Sandbox: agent runs in an isolated Vercel Sandbox VM · Host: agent runs directly on this machine (PC, VPS, or phone hosting the app)"
            >
              {(["sandbox", "host"] as const).map((mode) => (
                <Button
                  variant="bare"
                  size="none"
                  key={mode}
                  type="button"
                  disabled={streaming}
                  onClick={() => void setWorkspaceRuntimeMode(mode)}
                  className={cn(
                    "min-h-8 rounded-full px-3 py-1 text-xs capitalize transition-colors disabled:opacity-100",
                    runtimeMode === mode
                      ? isOs
                        ? "bg-os-field font-medium text-os-soft"
                        : "bg-surface font-medium text-foreground"
                      : mutedText,
                  )}
                >
                  {mode}
                </Button>
              ))}
            </div>
          )}
          <div className="flex items-center gap-1.5" data-tip="Safe: auto-approves edits & routine commands, denies destructive commands · Auto: allow all · Strict: approve edits & bash">
            <Shield className={cn("hidden h-3.5 w-3.5 shrink-0 sm:block", mutedText)} />
            <kit.Select
              value={approvalMode}
              onChange={(e) => setApprovalMode(e.target.value as CodingApprovalMode)}
              aria-label="Approval mode"
              className="!h-9 !w-auto !py-1.5 rounded-full px-3.5 text-xs sm:text-xs"
            >
              <option value="safe">Safe (deny destructive)</option>
              <option value="auto">Auto</option>
              <option value="strict">Strict (ask edits/bash)</option>
            </kit.Select>
          </div>
          <kit.Select
            value={thinkingLevel}
            onChange={(e) => setThinkingLevel(e.target.value as CodingThinkingLevel)}
            aria-label="Thinking effort"
            className="!h-9 !w-auto !py-1.5 rounded-full px-3.5 text-xs sm:text-xs"
          >
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
          </kit.Select>
          {selectedWorkspace && runtimeMode === "sandbox" && (
            <kit.Pill
              variant="secondary"
              onClick={handleStopSandbox}
              data-tip="Stop & snapshot sandbox"
              aria-label="Stop & snapshot sandbox"
              className="min-h-9 px-3.5 py-1.5"
            >
              <Square className="h-3 w-3" />
              <span className="hidden sm:inline">Snapshot</span>
            </kit.Pill>
          )}
        </div>
      </header>

      {/* Setup / Error Banner */}
      {(error || (status && !status.sandboxConfigured)) && (
        <div
          className={cn(
            "flex shrink-0 items-center justify-between gap-3 border-b px-4 py-2 text-[11px]",
            isOs
              ? "border-os-hairline bg-os-panel font-os-mono text-os-soft"
              : error
                ? "border-red-500/25 bg-red-500/10 text-red-200"
                : "border-amber-500/25 bg-amber-500/10 text-amber-200",
          )}
        >
          <span className="flex min-w-0 items-center gap-2 truncate" data-tip={error ?? status?.sandboxMessage ?? undefined}>
            <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", error ? "bg-red-400" : "bg-amber-400")} />
            <span className="truncate">{error ?? status?.sandboxMessage}</span>
          </span>
          {error && (
            <Button
              variant="bare"
              size="none"
              type="button"
              onClick={() => setError(null)}
              aria-label="Dismiss error"
              className="shrink-0 rounded-full p-0.5 opacity-70 transition-opacity hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      )}

      {/* Mobile Pane Switcher (< lg) */}
      <div
        className={cn(
          "flex shrink-0 items-center overflow-x-auto border-b px-2 py-1.5 lg:hidden",
          isOs ? "border-os-hairline" : "border-border",
        )}
      >
        <kit.SegmentedTabs
          items={[
            { id: "chat", label: "Agent", icon: Code2 },
            { id: "terminal", label: "Terminal", icon: Terminal },
            { id: "files", label: "Files", icon: FolderOpen },
            { id: "diff", label: "Diff", icon: GitCompare },
            { id: "preview", label: "Preview", icon: ExternalLink },
          ]}
          active={mobilePane}
          onSelect={(id) => {
            setMobilePane(id);
            if (id !== "chat") setInspectorTab(id);
          }}
        />
      </div>

      {/* Main Responsive Body */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* Desktop Workspace Rail */}
        <aside className={cn("hidden w-64 shrink-0 border-r lg:block", railBg)}>
          {renderWorkspaceList()}
        </aside>

        {/* Mobile Workspace Drawer */}
        {drawerOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <div className="fixed inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setDrawerOpen(false)} />
            <div className={cn("relative z-10 flex h-full w-72 max-w-[85vw] flex-col border-r", railBg)}>
              <Button
                variant="bare"
                size="none"
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close workspaces"
                className="absolute top-2.5 right-3 rounded-full p-1.5"
              >
                <X className="h-4 w-4" />
              </Button>
              {renderWorkspaceList()}
            </div>
          </div>
        )}

        {/* Center Pi Agent Chat Pane */}
        <section
          className={cn(
            "flex min-h-0 min-w-0 flex-1 flex-col",
            mobilePane !== "chat" && "hidden lg:flex",
          )}
        >
          <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-4 os-scrollbar">
            {messages.length === 0 ? (
              <div className="mx-auto max-w-xl py-8 space-y-5">
                <div className="space-y-1.5">
                  <h2 className={cn("font-semibold", isOs ? "text-xl tracking-[-0.02em] text-os-bright" : "text-base")}>
                    Build, test, and preview in an isolated Linux sandbox
                  </h2>
                  <p className={cn("text-xs leading-relaxed", mutedText)}>
                    Pi reads your workspace files, edits code, runs npm/git/test commands, and exposes live preview URLs.
                  </p>
                </div>
                <div className="grid gap-2.5">
                  {STARTER_PROMPTS.map((sp) => (
                    <Button
                      variant="bare"
                      size="none"
                      key={sp}
                      type="button"
                      onClick={() => handleSendPrompt(sp)}
                      className={cn(
                        "rounded-2xl border p-3.5 text-left text-xs transition",
                        isOs
                          ? "border-os-hairline bg-os-panel text-os-soft hover:border-os-bright/40 hover:text-os-bright"
                          : "border-border bg-surface hover:bg-surface-hover",
                      )}
                    >
                      {sp}
                    </Button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((m) => {
                const hasEvents = Array.isArray(m.events) && m.events.length > 0;
                if (m.role !== "user" && !m.content && !streaming && !hasEvents) return null;
                return (
                <div key={m.id} className={cn("flex flex-col gap-1.5", m.role === "user" ? "items-end" : "items-start")}>
                  <div
                    className={cn(
                      "max-w-[92%] sm:max-w-[82%] text-sm leading-relaxed whitespace-pre-wrap break-words",
                      m.role === "user"
                        ? isOs
                          ? "rounded-[20px] bg-os-tag px-4 py-2.5 text-os-bright"
                          : "rounded-2xl grad-brand-deep px-3.5 py-2.5 text-on-brand"
                        : isOs
                          ? "py-1 text-os-bright"
                          : "rounded-2xl border border-border bg-surface px-3.5 py-2.5 text-foreground",
                    )}
                  >
                    {m.content || (streaming ? "Thinking..." : "")}
                  </div>
                  {hasEvents && (
                    <div className="flex max-w-[92%] flex-wrap gap-1.5">
                      {m.events!
                        .filter((ev) => ev.type === "file-change" || ev.type === "tool-call")
                        .slice(0, 12)
                        .map((ev, idx) => (
                          <span
                            key={idx}
                            className={cn(
                              "rounded-full border px-2 py-0.5 font-mono text-[10px]",
                              isOs ? "border-os-hairline bg-os-field text-os-grey-2" : "border-border bg-background text-muted",
                            )}
                          >
                            {ev.type === "file-change" ? `${ev.action}: ${ev.path}` : `tool: ${ev.name}`}
                          </span>
                        ))}
                    </div>
                  )}
                </div>
                );
              })
            )}

            {streaming && (liveStatus || liveReasoning || liveEvents.length > 0) && (
              <div
                className={cn(
                  "rounded-xl border p-3 text-xs space-y-2",
                  isOs ? "border-os-hairline bg-os-field" : "border-border bg-surface/70",
                )}
              >
                {liveStatus && <div className="font-medium text-emerald-400">{liveStatus}</div>}
                {liveReasoning && (
                  <p className={cn("line-clamp-4 font-mono text-[11px]", mutedText)}>{liveReasoning}</p>
                )}
                {liveEvents.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {liveEvents.slice(-8).map((ev, i) => (
                      <span
                        key={i}
                        className={cn("rounded-md border px-2 py-0.5 font-mono text-[10px]", isOs ? "border-os-hairline" : "border-border")}
                      >
                        {ev.type === "tool-call"
                          ? `Running ${ev.name}`
                          : ev.type === "file-change"
                            ? `${ev.action} ${ev.path}`
                            : ev.type === "terminal"
                              ? `$ ${ev.command.slice(0, 40)}`
                              : ev.type}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
            {pendingApprovals.map((p) => (
              <div
                key={p.approvalId}
                className={cn(
                  "rounded-xl border p-3 text-xs space-y-2",
                  isOs ? "border-os-hairline bg-os-field" : "border-border bg-surface/70",
                )}
              >
                <div className="flex items-center gap-2 font-medium text-amber-400">
                  <Shield className="h-3.5 w-3.5 shrink-0" />
                  <span>Approval required: {p.name}</span>
                </div>
                <pre
                  className={cn(
                    "max-h-24 overflow-auto rounded-md p-2 font-mono text-[10px] whitespace-pre-wrap",
                    isOs ? "bg-os-bg text-os-grey-2" : "bg-background text-muted",
                  )}
                >
                  {typeof p.input === "string" ? p.input : JSON.stringify(p.input, null, 2).slice(0, 600)}
                </pre>
                <div className="flex gap-2">
                  <Button
                    variant="bare"
                    size="none"
                    type="button"
                    onClick={() => void respondToApproval(p.approvalId, true)}
                    className="rounded-full bg-emerald-500 px-3 py-1.5 text-[11px] font-medium text-white hover:bg-emerald-600"
                  >
                    Approve
                  </Button>
                  <Button
                    variant="bare"
                    size="none"
                    type="button"
                    onClick={() => void respondToApproval(p.approvalId, false)}
                    className="rounded-full border border-red-500/40 px-3 py-1.5 text-[11px] font-medium text-red-400 hover:bg-red-500/10"
                  >
                    Deny
                  </Button>
                </div>
              </div>
            ))}
            <div ref={chatEndRef} />
          </div>

          {/* Prompt Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSendPrompt();
            }}
            className={cn("shrink-0 border-t p-2.5 sm:p-3", isOs ? "border-os-hairline" : "border-border")}
          >
            <div className="flex items-end gap-2">
              <kit.TextArea
                rows={1}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void handleSendPrompt();
                  }
                }}
                placeholder="Ask Pi to build a feature, install packages, run tests, or fix errors..."
                className="min-h-[44px] max-h-36 min-w-0 flex-1 resize-none rounded-2xl px-3.5 py-2.5 text-sm sm:text-sm"
              />
              {streaming ? (
                <Button
                  variant="bare"
                  size="none"
                  type="button"
                  onClick={() => abortRef.current?.abort()}
                  className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full bg-red-500 px-4 text-xs font-medium text-white hover:bg-red-600"
                >
                  <Square className="h-3.5 w-3.5" />
                  Stop
                </Button>
              ) : (
                <kit.Pill type="submit" variant="primary" disabled={!prompt.trim()} className="min-h-11 px-4">
                  <Send className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Run</span>
                </kit.Pill>
              )}
            </div>
          </form>
        </section>

        {/* Right Inspector Pane (Terminal / Files / Diff / Preview) */}
        <section
          className={cn(
            "flex min-h-0 min-w-0 flex-col border-l lg:w-[44%] xl:w-[46%]",
            railBg,
            mobilePane === "chat" ? "hidden lg:flex" : "flex flex-1 lg:flex-none",
          )}
        >
          <div className={cn("hidden shrink-0 items-center border-b px-3 py-2 lg:flex", isOs ? "border-os-hairline" : "border-border")}>
            <kit.SegmentedTabs
              items={[
                { id: "terminal", label: "Terminal", icon: Terminal },
                { id: "files", label: "Files", icon: FolderOpen },
                { id: "diff", label: "Diff", icon: GitCompare },
                { id: "preview", label: "Preview", icon: ExternalLink },
              ]}
              active={inspectorTab}
              onSelect={setInspectorTab}
            />
          </div>
          <div className="min-h-0 flex-1 overflow-hidden">
            {renderInspector(mobilePane === "chat" ? inspectorTab : mobilePane)}
          </div>
        </section>
      </div>
    </div>
  );
}
