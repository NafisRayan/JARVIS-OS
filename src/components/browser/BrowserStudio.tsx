"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Camera,
  Check,
  Globe,
  Hand,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  Shield,
  Square,
  Trash2,
  X,
} from "lucide-react";
import type { BrowserPendingAction } from "@/db/schema";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type RuntimeMode = "host" | "cloud";
type ApprovalMode = "safe" | "auto" | "strict";

type SessionSummary = {
  id: number;
  name: string;
  runtimeMode: RuntimeMode;
  approvalMode: ApprovalMode;
  status: "idle" | "running" | "waiting-approval" | "waiting-human" | "stopped" | "error";
  currentUrl: string | null;
  pageTitle: string | null;
  lastScreenshot: string | null;
  pendingAction: BrowserPendingAction | null;
  lastError: string | null;
  updatedAt: string;
};

type BrowserMsg = {
  id: number | string;
  role: "user" | "assistant" | "system";
  content: string;
};

type RuntimeStatus = {
  cloudConfigured: boolean;
  hostChromeDetected: boolean;
  recommendedMode: RuntimeMode;
  providerConfigured: boolean;
  providerName: string;
  model: string;
};

type Props = {
  theme: "os" | "basic";
  active?: boolean;
  backHref?: string;
};

export default function BrowserStudio({ theme, active = true, backHref }: Props) {
  const isOs = theme === "os";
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
  const [mobilePane, setMobilePane] = useState<"agent" | "viewport">("agent");

  const abortRef = useRef<AbortController | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const selected = sessions.find((s) => s.id === selectedId) ?? null;

  const loadSessionDetail = useCallback(async (id: number) => {
    try {
      const res = await fetch(`/api/browser/sessions?id=${id}`, { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { session: SessionSummary; messages: BrowserMsg[] };
      setSessions((prev) => prev.map((s) => (s.id === data.session.id ? data.session : s)));
      setMessages(data.messages);
      setUrlInput(data.session.currentUrl ?? "");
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
      const data = (await res.json()) as { session?: SessionSummary; error?: string };
      if (!res.ok || !data.session) throw new Error(data.error || "Could not create session.");
      setSessions((prev) => [data.session!, ...prev]);
      selectSession(data.session.id);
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
      const data = (await res.json()) as { session?: SessionSummary; error?: string };
      if (!res.ok || !data.session) throw new Error(data.error || "Update failed.");
      setSessions((prev) => prev.map((s) => (s.id === data.session!.id ? data.session! : s)));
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
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { session?: SessionSummary; error?: string };
      if (!res.ok || !data.session) throw new Error(data.error || "Action failed.");
      setSessions((prev) => prev.map((s) => (s.id === data.session!.id ? data.session! : s)));
      setUrlInput(data.session.currentUrl ?? "");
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

  const streamTurn = async (body: Record<string, unknown>, optimisticUserText?: string) => {
    if (!selected || streaming) return;
    setStreaming(true);
    setError(null);
    if (optimisticUserText) {
      setMessages((prev) => [...prev, { id: `tmp-${Date.now()}`, role: "user", content: optimisticUserText }]);
    }

    const ctrl = new AbortController();
    abortRef.current = ctrl;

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

  // Design-system tokens per skin. The os branch uses the OS terminal tokens
  // (theme-aware: --color-os-* flip under light preference) exactly like
  // CodingStudio; the basic branch keeps its soft-surface language.
  const shellCls = isOs
    ? "bg-os-bg text-os-bright font-os-sans"
    : "bg-background text-foreground";
  const panelCls = isOs
    ? "border-os-hairline bg-os-panel"
    : "border-border bg-surface";
  const mutedCls = isOs ? "text-os-grey-2" : "text-muted-foreground";
  const hairlineCls = isOs ? "border-os-hairline" : "border-border";
  const inputCls = isOs
    ? "border-os-hairline bg-transparent font-os-mono outline-none placeholder:text-os-grey focus:border-os-bright"
    : "border-border bg-transparent outline-none focus:border-emerald-400";
  const activePillCls = isOs
    ? "bg-os-bright/10 font-medium text-os-bright ring-1 ring-os-hairline"
    : "bg-emerald-500/25 text-emerald-300";
  const groupCls = isOs ? "border-os-hairline" : "border-white/15";
  const primaryBtnCls = isOs
    ? "bg-os-bright font-medium text-os-ink hover:opacity-90"
    : "bg-emerald-500 font-medium text-black hover:bg-emerald-400";
  const softBtnCls = isOs
    ? "text-os-soft hover:text-os-bright"
    : "text-emerald-300 hover:bg-emerald-500/30";
  const dangerBtnCls = isOs
    ? "border border-os-hairline text-red-500 hover:bg-red-500/10"
    : "border border-red-400/40 text-red-300 hover:bg-red-500/15";
  const iconBtnCls = isOs ? "text-os-soft hover:text-os-bright" : "hover:bg-white/10";
  const bubbleUserCls = isOs
    ? "bg-os-bright/10 text-os-bright"
    : "bg-emerald-500/15 text-emerald-100";
  const bubbleAgentCls = isOs
    ? "border border-os-hairline bg-os-panel"
    : "border border-white/10 bg-white/[0.03]";
  const monoLogCls = isOs
    ? "border-os-hairline bg-os-panel font-os-mono text-os-grey-2"
    : "border-white/10 bg-black/25 font-mono text-white/70";
  const warnCardCls = isOs
    ? "border-os-hairline bg-os-panel"
    : "border-amber-400/40 bg-amber-500/10";
  const warnTitleCls = isOs ? "text-os-bright" : "text-amber-200";
  const warnIconCls = isOs ? "text-os-soft" : "text-amber-400";
  const brandIconCls = isOs ? "text-os-soft" : "text-emerald-400";
  const dangerBannerCls = isOs
    ? "bg-red-500/10 text-red-500"
    : "bg-red-500/15 text-red-300";

  return (
    <div className={`flex h-dvh w-full flex-col overflow-hidden pt-[env(safe-area-inset-top)] ${shellCls}`}>
      {/* Header */}
      <header className={`flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5 ${isOs ? "md:min-h-[80px] md:pr-[330px]" : ""} ${panelCls}`}>
        <div className="flex items-center gap-2.5">
          {backHref && (
            <Link
              href={backHref}
              aria-label="Back to chat"
              className="rounded-full p-1.5 text-os-soft hover:text-os-bright"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
          )}
          <Globe className={`h-4 w-4 ${brandIconCls}`} />
          <div className={`text-sm font-semibold ${isOs ? "font-os-mono tracking-[0.06em]" : ""}`}>Agent Browser</div>
          {status && (
            <span className={`hidden text-xs sm:inline ${mutedCls}`}>
              · {status.model || "No model"}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {selected && (
            <>
              <div className={`inline-flex rounded-full border p-0.5 text-xs ${groupCls}`} role="group" aria-label="Browser runtime mode">
                {(["host", "cloud"] as const).map((mode) => (
                  <Button
                    variant="bare"
                    size="none"
                    key={mode}
                    type="button"
                    disabled={streaming}
                    onClick={() => void patchSession({ runtimeMode: mode })}
                    className={`rounded-full px-2.5 py-0.5 capitalize transition disabled:opacity-100 ${
                      selected.runtimeMode === mode ? activePillCls : mutedCls
                    }`}
                  >
                    {mode}
                  </Button>
                ))}
              </div>

              <div className={`inline-flex items-center rounded-full border p-0.5 text-xs ${groupCls}`} role="group" aria-label="Approval policy">
                <Shield className={`ml-1.5 mr-1 h-3 w-3 ${warnIconCls}`} />
                {(["safe", "auto", "strict"] as const).map((tier) => (
                  <Button
                    variant="bare"
                    size="none"
                    key={tier}
                    type="button"
                    disabled={streaming}
                    onClick={() => void patchSession({ approvalMode: tier })}
                    className={`rounded-full px-2 py-0.5 capitalize transition disabled:opacity-100 ${
                      selected.approvalMode === tier ? activePillCls : mutedCls
                    }`}
                  >
                    {tier}
                  </Button>
                ))}
              </div>
            </>
          )}

          {/* Mobile pane switcher */}
          <div className={`inline-flex rounded-full border p-0.5 text-xs lg:hidden ${groupCls}`}>
            <Button
              variant="bare"
              size="none"
              type="button"
              onClick={() => setMobilePane("agent")}
              className={`rounded-full px-2.5 py-0.5 ${mobilePane === "agent" ? activePillCls : mutedCls}`}
            >
              Agent
            </Button>
            <Button
              variant="bare"
              size="none"
              type="button"
              onClick={() => setMobilePane("viewport")}
              className={`rounded-full px-2.5 py-0.5 ${mobilePane === "viewport" ? activePillCls : mutedCls}`}
            >
              Viewport
            </Button>
          </div>
        </div>
      </header>

      {error && (
        <div role="alert" className={`flex items-center justify-between px-4 py-2 text-xs ${dangerBannerCls}`}>
          <span>{error}</span>
          <Button variant="bare" size="none" type="button" aria-label="Dismiss error" onClick={() => setError(null)}>
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
      )}

      {/* Main split body */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left column: Sessions + Agent chat */}
        <section
          aria-label="Agent controls"
          className={`${
            mobilePane === "agent" ? "flex" : "hidden"
          } min-h-0 w-full flex-col border-r lg:flex lg:w-[400px] lg:shrink-0 ${panelCls}`}
        >
          {/* Session bar */}
          <div className={`border-b p-3 ${hairlineCls}`}>
            <div className="flex gap-1.5">
              <Input
                variant="bare"
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="New browser session…"
                aria-label="New browser session name"
                className={`min-w-0 flex-1 rounded-lg border px-2.5 py-1.5 text-xs ${inputCls}`}
              />
              <Button
                variant="bare"
                size="none"
                type="button"
                disabled={creating}
                onClick={() => void handleCreateSession()}
                aria-label="Create browser session"
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium disabled:opacity-50 ${softBtnCls}`}
              >
                <Plus className="h-3.5 w-3.5" /> New
              </Button>
            </div>
            {sessions.length > 0 && (
              <div className="mt-2 flex gap-1.5 overflow-x-auto pb-0.5">
                {sessions.map((s) => (
                  <div
                    key={s.id}
                    className={`flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-xs ${
                      s.id === selectedId
                        ? activePillCls
                        : isOs
                          ? "border-transparent hover:bg-os-bright/[0.05] text-os-soft"
                          : "border-white/10 hover:bg-white/5"
                    }`}
                  >
                    <Button variant="bare" size="none" type="button" onClick={() => selectSession(s.id)} className="max-w-[120px] truncate">
                      {s.name}
                    </Button>
                    <Button
                      variant="bare"
                      size="none"
                      type="button"
                      aria-label={`Delete ${s.name}`}
                      onClick={() => void handleDeleteSession(s.id)}
                      className="opacity-60 hover:opacity-100"
                    >
                      <Trash2 className="h-3 w-3" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Messages & activity */}
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3 text-sm">
            {!selected ? (
              <p className={`text-xs ${mutedCls}`}>
                Create a session to let JARVIS browse the web, fill forms, and hand control back to you for logins or CAPTCHAs.
              </p>
            ) : messages.length === 0 ? (
              <p className={`text-xs ${mutedCls}`}>
                Ask JARVIS to navigate, research, compare prices, or automate a web task. In <strong>Safe</strong> mode, it pauses before sensitive actions.
              </p>
            ) : (
              messages.map((m) => (
                <div
                  key={m.id}
                  className={`rounded-xl px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap ${
                    m.role === "user"
                      ? bubbleUserCls
                      : bubbleAgentCls
                  }`}
                >
                  {m.content}
                </div>
              ))
            )}

            {activityLog.length > 0 && (
              <div className={`rounded-lg border p-2 text-[11px] ${monoLogCls}`}>
                {activityLog.slice(-6).map((line, i) => (
                  <div key={i} className="truncate">
                    → {line}
                  </div>
                ))}
              </div>
            )}

            {/* Approval / Human takeover card */}
            {selected?.pendingAction && (
              <div className={`rounded-xl border p-3 text-xs ${warnCardCls}`}>
                <div className={`flex items-center gap-1.5 font-semibold ${warnTitleCls}`}>
                  {selected.pendingAction.kind === "human" ? (
                    <>
                      <Hand className="h-3.5 w-3.5" /> Manual takeover needed
                    </>
                  ) : (
                    <>
                      <Shield className="h-3.5 w-3.5" /> Approval required ({selected.pendingAction.tool})
                    </>
                  )}
                </div>
                <p className={`mt-1 ${isOs ? "text-os-soft" : "text-white/80"}`}>{selected.pendingAction.reason}</p>
                <div className="mt-2.5 flex gap-2">
                  {selected.pendingAction.kind === "human" ? (
                    <Button
                      variant="bare"
                      size="none"
                      type="button"
                      disabled={streaming}
                      onClick={() => void streamTurn({ resumeHuman: true })}
                      className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 disabled:opacity-50 ${primaryBtnCls}`}
                    >
                      <Play className="h-3.5 w-3.5" /> I&apos;ve completed it — Resume
                    </Button>
                  ) : (
                    <>
                      <Button
                        variant="bare"
                        size="none"
                        type="button"
                        disabled={streaming}
                        onClick={() =>
                          void streamTurn({
                            approvalDecision: { actionId: selected.pendingAction!.actionId, approved: true },
                          })
                        }
                        className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 disabled:opacity-50 ${primaryBtnCls}`}
                      >
                        <Check className="h-3.5 w-3.5" /> Approve
                      </Button>
                      <Button
                        variant="bare"
                        size="none"
                        type="button"
                        disabled={streaming}
                        onClick={() =>
                          void streamTurn({
                            approvalDecision: { actionId: selected.pendingAction!.actionId, approved: false },
                          })
                        }
                        className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 disabled:opacity-50 ${dangerBtnCls}`}
                      >
                        <X className="h-3.5 w-3.5" /> Deny
                      </Button>
                    </>
                  )}
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Prompt composer — below md the OS pill nav floats bottom-center
              over this pane, so pad clear of it; md+ docks the pill top-right. */}
          <form onSubmit={handleSend} className={`border-t p-3 pb-[calc(52px+env(safe-area-inset-bottom))] md:pb-3 ${hairlineCls}`}>
            <div className="flex gap-2">
              <Input
                variant="bare"
                type="text"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                disabled={!selected || streaming}
                placeholder={selected ? "Tell the browser agent what to do…" : "Create a session first"}
                aria-label="Browser agent instruction"
                className={`min-w-0 flex-1 rounded-xl border px-3 py-2 text-xs disabled:opacity-50 ${inputCls}`}
              />
              {streaming ? (
                <Button
                  variant="bare"
                  size="none"
                  type="button"
                  aria-label="Abort browser turn"
                  onClick={() => abortRef.current?.abort()}
                  className={`inline-flex items-center gap-1 rounded-xl px-3 py-2 text-xs ${dangerBtnCls}`}
                >
                  <Square className="h-3.5 w-3.5" /> Stop
                </Button>
              ) : (
                <Button
                  variant="bare"
                  size="none"
                  type="submit"
                  disabled={!selected || !prompt.trim()}
                  aria-label="Run browser instruction"
                  className={`inline-flex items-center gap-1 rounded-xl px-3 py-2 text-xs disabled:opacity-40 ${primaryBtnCls}`}
                >
                  <Send className="h-3.5 w-3.5" /> Run
                </Button>
              )}
            </div>
          </form>
        </section>

        {/* Right column: Live browser chrome + clickable viewport */}
        <section
          aria-label="Live browser viewport"
          className={`${mobilePane === "viewport" ? "flex" : "hidden"} min-h-0 flex-1 flex-col lg:flex`}
        >
          {/* Browser address bar */}
          <div className={`flex flex-wrap items-center gap-1.5 border-b px-3 py-2 ${panelCls}`}>
            <Button
              variant="bare"
              size="none"
              type="button"
              aria-label="Back"
              disabled={!selected || busyAction || streaming}
              onClick={() => void runManual({ action: "back" })}
              className={`rounded-lg p-1.5 disabled:opacity-40 ${iconBtnCls}`}
            >
              <ArrowLeft className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="bare"
              size="none"
              type="button"
              aria-label="Reload page"
              disabled={!selected || busyAction || streaming}
              onClick={() => void runManual({ action: "reload" })}
              className={`rounded-lg p-1.5 disabled:opacity-40 ${iconBtnCls}`}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${busyAction ? "animate-spin" : ""}`} />
            </Button>
            <form
              className="flex min-w-0 flex-1 gap-1.5"
              onSubmit={(e) => {
                e.preventDefault();
                if (urlInput.trim()) void runManual({ action: "navigate", url: urlInput.trim() });
              }}
            >
              <Input
                variant="bare"
                type="text"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                disabled={!selected || busyAction || streaming}
                placeholder="https://example.com"
                aria-label="Browser URL"
                className={`min-w-0 flex-1 rounded-lg border px-2.5 py-1 text-xs disabled:opacity-100 ${inputCls}`}
              />
              <Button
                variant="bare"
                size="none"
                type="submit"
                disabled={!selected || !urlInput.trim() || busyAction || streaming}
                className={`rounded-lg px-2.5 py-1 text-xs disabled:opacity-40 ${activePillCls}`}
              >
                Go
              </Button>
            </form>
            <Button
              variant="bare"
              size="none"
              type="button"
              aria-label="Refresh screenshot"
              disabled={!selected || busyAction || streaming}
              onClick={() => void runManual({ action: "screenshot" })}
              className={`rounded-lg p-1.5 disabled:opacity-40 ${iconBtnCls}`}
              title="Refresh viewport"
            >
              <Camera className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="bare"
              size="none"
              type="button"
              aria-label="Stop browser process"
              disabled={!selected || busyAction || streaming}
              onClick={() => void runManual({ action: "stop" })}
              className={`rounded-lg p-1.5 disabled:opacity-40 ${isOs ? "text-os-soft hover:text-os-bright" : "text-amber-300 hover:bg-white/10"}`}
              title="Close browser process"
            >
              <Square className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="bare"
              size="none"
              type="button"
              aria-label="Clear session messages"
              disabled={!selected || busyAction || streaming}
              onClick={() => void runManual({ action: "clear" })}
              className={`rounded-lg p-1.5 disabled:opacity-40 ${iconBtnCls}`}
              title="Clear history"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </Button>
          </div>

          {/* Clickable live viewport canvas */}
          <div className="relative flex min-h-0 flex-1 flex-col items-center justify-center overflow-auto bg-black/40 p-3">
            {selected?.lastScreenshot ? (
              <Button
                variant="bare"
                size="none"
                type="button"
                onClick={handleViewportClick}
                aria-label="Interactive browser viewport — click to send pointer event"
                className={`group relative max-h-full max-w-full cursor-crosshair overflow-hidden rounded-xl border shadow-2xl focus:outline-none ${isOs ? "border-os-hairline focus:ring-1 focus:ring-os-hairline" : "border-white/15 focus:ring-2 focus:ring-emerald-400"}`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  ref={imgRef}
                  src={selected.lastScreenshot}
                  alt={selected.pageTitle ? `Browser viewport: ${selected.pageTitle}` : "Live browser viewport"}
                  className="block max-h-[calc(100dvh-180px)] w-auto object-contain"
                />
                {(streaming || busyAction) && (
                  <span className={`absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] ${isOs ? "bg-os-ink/75 text-os-bright" : "bg-black/75 text-emerald-300"}`}>
                    <Loader2 className="h-3 w-3 animate-spin" /> Working…
                  </span>
                )}
              </Button>
            ) : (
              <div className={`max-w-md text-center text-xs ${mutedCls}`}>
                <Globe className="mx-auto mb-2 h-8 w-8 opacity-40" />
                <p>No active page yet. Enter a URL above or send an instruction to launch Chromium.</p>
                {status && !status.cloudConfigured && !status.hostChromeDetected && (
                  <p className={`mt-2 ${isOs ? "text-os-grey-2" : "text-amber-300/90"}`}>
                    Install <code>playwright-core</code> locally for Host mode, or set <code>BROWSER_WS_URL</code> for Cloud mode.
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Manual keyboard input bar for human takeover */}
          {selected && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!typeInput) return;
                const text = typeInput;
                setTypeInput("");
                void runManual({ action: "typeText", text, submit: true });
              }}
              className={`flex items-center gap-2 border-t px-3 py-2 text-xs ${panelCls}`}
            >
              <span className={mutedCls}>Manual takeover:</span>
              <Input
                variant="bare"
                type="text"
                value={typeInput}
                onChange={(e) => setTypeInput(e.target.value)}
                disabled={busyAction || streaming}
                placeholder="Click a field in the viewport above, then type here & press Enter…"
                aria-label="Manual keyboard input for browser viewport"
                className={`min-w-0 flex-1 rounded-lg border px-2.5 py-1 text-xs ${inputCls}`}
              />
              <Button
                variant="bare"
                size="none"
                type="submit"
                disabled={!typeInput || busyAction || streaming}
                className={`rounded-lg px-2.5 py-1 disabled:opacity-40 ${activePillCls}`}
              >
                Send Keys
              </Button>
            </form>
          )}
        </section>
      </div>
    </div>
  );
}
