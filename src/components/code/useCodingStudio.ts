"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  CodingApprovalMode,
  CodingPendingApproval,
  CodingStreamEvent,
  CodingThinkingLevel,
} from "@/lib/coding-agent";
import type { EngineStatus, MessageRow, RuntimeMode, TerminalEntry, WorkspaceDraft, WorkspaceSummary } from "./types";

/** State, fetches and NDJSON turn streaming behind the Code studio. */
export function useCodingStudio(active: boolean) {
  const [status, setStatus] = useState<EngineStatus | null>(null);
  const [workspaces, setWorkspaces] = useState<WorkspaceSummary[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [messages, setMessages] = useState<MessageRow[]>([]);
  const [loadingWorkspaces, setLoadingWorkspaces] = useState(true);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState<WorkspaceDraft>({ name: "", runtime: "node24", port: 3000 });

  const [prompt, setPrompt] = useState("");
  const [approvalMode, setApprovalMode] = useState<CodingApprovalMode>("safe");
  const [runtimeMode, setRuntimeMode] = useState<RuntimeMode>("sandbox");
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
    if (!messages.length && !streaming) return; // keep the intro card in view
    chatEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, liveEvents.length, streaming]);

  const handleCreateWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.name.trim();
    if (!trimmed) return;
    setError(null);
    const res = await fetch("/api/code/workspaces", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: trimmed,
        runtime: draft.runtime,
        approvalMode,
        previewPort: draft.port,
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
    setDraft((d) => ({ ...d, name: "" }));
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
  const setWorkspaceRuntimeMode = async (mode: RuntimeMode) => {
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

  const stopStreaming = () => abortRef.current?.abort();

  return {
    status,
    workspaces,
    selectedId,
    selectedWorkspace,
    selectWorkspace,
    loadingWorkspaces,
    messages,
    drawerOpen,
    setDrawerOpen,
    creating,
    setCreating,
    draft,
    setDraft,
    handleCreateWorkspace,
    handleDeleteWorkspace,
    prompt,
    setPrompt,
    approvalMode,
    setApprovalMode,
    runtimeMode,
    setWorkspaceRuntimeMode,
    thinkingLevel,
    setThinkingLevel,
    streaming,
    stopStreaming,
    handleSendPrompt,
    pendingApprovals,
    respondToApproval,
    liveStatus,
    liveReasoning,
    liveEvents,
    error,
    setError,
    chatEndRef,
    terminalLogs,
    cmdInput,
    setCmdInput,
    runningCmd,
    handleRunCommand,
    files,
    loadingFiles,
    selectedFile,
    handleRefreshFiles,
    handleReadFile,
    diffData,
    loadingDiff,
    handleRefreshDiff,
    previewPortInput,
    setPreviewPortInput,
    previewUrl,
    handleRefreshPreview,
    handleStopSandbox,
  };
}
