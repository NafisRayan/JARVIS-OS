"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { BrowserPendingAction } from "@/db/schema";
import type { BrowserMsg, RuntimeStatus, SessionSummary } from "./types";

type ActionReply = { session?: SessionSummary; error?: string; notice?: string };

/** The session from a reply, or an error that says what went wrong. A crashed
 * route can answer with an empty body, which `res.json()` cannot parse. */
async function readSession(res: Response, fallback: string) {
  const data = (await res.json().catch(() => null)) as ActionReply | null;
  if (!res.ok || !data?.session) throw new Error(data?.error || `${fallback} (HTTP ${res.status})`);
  return { session: data.session, notice: data.notice };
}

/** State, fetches and NDJSON turn streaming behind the Agent Browser. */
export function useBrowserStudio(active: boolean) {
  const [status, setStatus] = useState<RuntimeStatus | null>(null);
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const selectedIdRef = useRef<number | null>(null);
  const [messages, setMessages] = useState<BrowserMsg[]>([]);
  const [activityLog, setActivityLog] = useState<string[]>([]);
  const [prompt, setPrompt] = useState("");
  const [urlInput, setUrlInput] = useState("");
  const [typeInput, setTypeInput] = useState("");
  const [newName, setNewName] = useState("");
  const [creating, setCreating] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const selected = sessions.find((s) => s.id === selectedId) ?? null;

  const loadSessionDetail = useCallback(async (id: number): Promise<SessionSummary | undefined> => {
    try {
      const res = await fetch(`/api/browser/sessions?id=${id}`, { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { session: SessionSummary; messages: BrowserMsg[] };
      setSessions((prev) => prev.map((s) => (s.id === data.session.id ? data.session : s)));
      if (selectedIdRef.current === id) {
        setMessages(data.messages);
        setUrlInput(data.session.currentUrl ?? "");
      }
      return data.session;
    } catch {
      // ignore transient poll errors
    }
  }, []);

  // Reset + fetch on selection change. The resets live in a helper invoked
  // from event handlers (not inline setState) so no setState runs
  // synchronously in an effect body, and callers never invoke setState
  // from inside an updater.
  const selectSession = useCallback(
    (id: number | null) => {
      selectedIdRef.current = id;
      setSelectedId(id);
      if (id) {
        setActivityLog([]);
        void loadSessionDetail(id);
      } else {
        setMessages([]);
        setUrlInput("");
      }
    },
    [loadSessionDetail],
  );

  // Returns the id to auto-select, or null when the current selection stands.
  const loadSessions = useCallback(async (): Promise<number | null> => {
    try {
      const [statusRes, listRes] = await Promise.all([
        fetch("/api/browser", { cache: "no-store" }),
        fetch("/api/browser/sessions", { cache: "no-store" }),
      ]);
      if (statusRes.ok) {
        setStatus((await statusRes.json()) as RuntimeStatus);
      }
      if (listRes.ok) {
        const data = (await listRes.json()) as { sessions: SessionSummary[] };
        setSessions(data.sessions);
        const prev = selectedIdRef.current;
        const next = prev && data.sessions.some((s) => s.id === prev) ? prev : data.sessions[0]?.id ?? null;
        return next !== prev ? next : null;
      }
      const failed = (await listRes.json().catch(() => null)) as { error?: string } | null;
      setError(failed?.error || `Could not load browser sessions. (HTTP ${listRes.status})`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load browser sessions.");
    }
    return null;
  }, []);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    void (async () => {
      // Auto-pick runs inside the async continuation — no synchronous
      // setState in the effect body.
      const firstId = await loadSessions();
      if (!cancelled && firstId !== null) selectSession(firstId);
    })();
    return () => {
      cancelled = true;
    };
  }, [active, loadSessions, selectSession]);

  useEffect(() => {
    if (selectedId === null) return;
    let cancelled = false;
    void (async () => {
      if (!cancelled) await loadSessionDetail(selectedId);
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedId, loadSessionDetail]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, activityLog]);

  const handleCreateSession = async () => {
    const name = newName.trim() || `Browser ${sessions.length + 1}`;
    setCreating(true);
    setError(null);
    try {
      const res = await fetch("/api/browser/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          runtimeMode: status?.recommendedMode ?? "host",
          approvalMode: "safe",
        }),
      });
      const { session } = await readSession(res, "Could not create session.");
      setSessions((prev) => [session, ...prev]);
      selectSession(session.id);
      setNewName("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create session.");
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteSession = async (id: number) => {
    if (streaming) return;
    setError(null);
    try {
      const res = await fetch(`/api/browser/sessions?id=${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to delete session.");
      const next = sessions.filter((s) => s.id !== id);
      setSessions(next);
      if (selectedId === id) selectSession(next[0]?.id ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Delete failed.");
    }
  };

  const patchSession = async (patch: Partial<Pick<SessionSummary, "runtimeMode" | "approvalMode">>) => {
    if (!selected || streaming) return;
    setError(null);
    try {
      const res = await fetch("/api/browser/sessions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: selected.id, ...patch }),
      });
      const { session } = await readSession(res, "Update failed.");
      setSessions((prev) => prev.map((s) => (s.id === session.id ? session : s)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Update failed.");
    }
  };

  const runManual = async (payload: Record<string, unknown>) => {
    if (!selected || busyAction || streaming) return;
    setBusyAction(true);
    setError(null);
    try {
      const res = await fetch(`/api/browser/sessions/${selected.id}/actions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // Say which screenshot this input is aimed at, so the server can refuse
        // it if the page has moved on.
        body: JSON.stringify(
          payload.action === "clickAt" || payload.action === "typeText"
            ? { ...payload, viewId: selected.screenshotPageId }
            : payload,
        ),
      });
      const { session, notice } = await readSession(res, "Action failed.");
      if (notice) setError(notice);
      setSessions((prev) => prev.map((s) => (s.id === session.id ? session : s)));
      setUrlInput(session.currentUrl ?? "");
      if (payload.action === "clear") {
        setMessages([]);
        setActivityLog([]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed.");
    } finally {
      setBusyAction(false);
    }
  };

  /** After Stop or an error: show the page the turn ended on. The server may still
   * be finishing its last step, so wait for that briefly. */
  const refreshAfterTurn = async (id: number) => {
    for (let attempt = 0; attempt < 6 && !abortRef.current; attempt++) {
      if (attempt > 0) await new Promise((r) => setTimeout(r, 500));
      const session = await loadSessionDetail(id);
      if (session && session.status !== "running") return;
    }
  };

  const streamTurn = async (body: Record<string, unknown>, optimisticUserText?: string) => {
    if (!selected || streaming) return;
    setStreaming(true);
    setError(null);
    if (optimisticUserText) {
      setMessages((prev) => [...prev, { id: `tmp-${Date.now()}`, role: "user", content: optimisticUserText }]);
    }

    const ctrl = new AbortController();
    abortRef.current = ctrl;
    let finished = false;

    try {
      const res = await fetch("/api/browser", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: selected.id, ...body }),
        signal: ctrl.signal,
      });

      if (!res.ok || !res.body) {
        const errData = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(errData?.error || `HTTP ${res.status}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const ev = JSON.parse(line) as {
            type: string;
            tool?: string;
            input?: Record<string, unknown>;
            url?: string;
            title?: string;
            screenshot?: string;
            viewId?: string;
            text?: string;
            message?: string;
            action?: BrowserPendingAction;
            session?: SessionSummary;
          };
          if (ev.type === "tool" && ev.tool) {
            setActivityLog((prev) => [...prev.slice(-20), `${ev.tool}(${JSON.stringify(ev.input ?? {})})`]);
          } else if (ev.type === "viewport" && ev.screenshot) {
            setUrlInput(ev.url ?? "");
            setSessions((prev) =>
              prev.map((s) =>
                s.id === selected.id
                  ? {
                      ...s,
                      currentUrl: ev.url ?? s.currentUrl,
                      pageTitle: ev.title ?? s.pageTitle,
                      lastScreenshot: ev.screenshot ?? s.lastScreenshot,
                      screenshotPageId: ev.viewId ?? null,
                    }
                  : s,
              ),
            );
          } else if ((ev.type === "approval-required" || ev.type === "human-required") && ev.action) {
            setSessions((prev) =>
              prev.map((s) =>
                s.id === selected.id
                  ? {
                      ...s,
                      status: ev.type === "human-required" ? "waiting-human" : "waiting-approval",
                      pendingAction: ev.action!,
                    }
                  : s,
              ),
            );
          } else if (ev.type === "text" && ev.text) {
            setMessages((prev) => [...prev, { id: `asst-${Date.now()}`, role: "assistant", content: ev.text! }]);
          } else if (ev.type === "done" && ev.session) {
            finished = true;
            setSessions((prev) => prev.map((s) => (s.id === ev.session!.id ? ev.session! : s)));
          } else if (ev.type === "error" && ev.message) {
            setError(ev.message);
          }
        }
      }
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        setError(err instanceof Error ? err.message : "Browser agent stream failed.");
      }
    } finally {
      abortRef.current = null;
      setStreaming(false);
      if (!finished) void refreshAfterTurn(selected.id);
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = prompt.trim();
    if (!text || !selected || streaming) return;
    setPrompt("");
    await streamTurn({ prompt: text, approvalMode: selected.approvalMode }, text);
  };

  const handleViewportClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    const img = imgRef.current;
    if (!img || !selected || streaming || busyAction) return;
    const rect = img.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const x = ((e.clientX - rect.left) / rect.width) * 1280;
    const y = ((e.clientY - rect.top) / rect.height) * 720;
    void runManual({ action: "clickAt", x, y });
  };

  const stopStreaming = () => abortRef.current?.abort();

  return {
    status,
    sessions,
    selected,
    selectSession,
    messages,
    activityLog,
    prompt,
    setPrompt,
    urlInput,
    setUrlInput,
    typeInput,
    setTypeInput,
    newName,
    setNewName,
    creating,
    streaming,
    stopStreaming,
    busyAction,
    error,
    setError,
    imgRef,
    messagesEndRef,
    handleCreateSession,
    handleDeleteSession,
    patchSession,
    runManual,
    streamTurn,
    handleSend,
    handleViewportClick,
  };
}
