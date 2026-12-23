"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

export type Todo = { id: number; text: string; done: boolean; createdAt: string; completedAt: string | null };
export type Note = { id: number; title: string; body: string; createdAt: string };
export type Memory = { id: number; content: string; source: "user" | "agent"; createdAt: string };
export type Reminder = { id: number; text: string; dueAt: string; fired: boolean };
export type CalendarEvent = { id: number; title: string; startAt: string; notes: string };
export type Automation = {
  id: number;
  name: string;
  whenText: string;
  thenText: string;
  triggerSource: string | null;
  enabled: boolean;
  lastCheckedAt: string | null;
  lastResult: string;
};
export type AutomationRun = {
  id: number;
  ruleId: number;
  ruleName: string;
  ok: boolean;
  result: string;
  createdAt: string;
};
export type HistoryHit = { id: number; role: string; content: string; createdAt: string };

export type Result<T> = { ok: true; data: T } | { ok: false; error: string };

/** Fetch JSON and fold HTTP / network failures into a typed result. */
export async function request<T>(url: string, init?: RequestInit): Promise<Result<T>> {
  try {
    const res = await fetch(url, init);
    const body = (await res.json().catch(() => null)) as (T & { error?: unknown }) | null;
    if (!res.ok) {
      const error = typeof body?.error === "string" ? body.error : `Request failed (${res.status})`;
      return { ok: false, error };
    }
    return { ok: true, data: body as T };
  } catch {
    return { ok: false, error: "Network error" };
  }
}

/** JSON request init for POST / PATCH bodies. */
export function jsonBody(method: "POST" | "PATCH", body: unknown): RequestInit {
  return { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
}

export const deleteInit: RequestInit = { method: "DELETE" };

async function loadList<T>(url: string, key: string, signal?: AbortSignal): Promise<T[]> {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(String(res.status));
  const body = (await res.json()) as Partial<Record<string, T[]>>;
  return body[key] ?? [];
}

export type ListState<T> = { status: "idle" } | { status: "error" } | { status: "ready"; items: T[] };

/** Mounted lists by URL. An Undo toast outlives the section that raised it, so
 * its reload has to reach whichever instance is on screen now. */
const mounted = new Map<string, Set<(items: unknown[]) => void>>();

/**
 * One section's list: fetched the first time the view is active, refreshed
 * on demand after a mutation. Loading is derived (`active` + idle), so the
 * effect never sets state synchronously.
 */
export function useList<T>(url: string, key: string, active: boolean) {
  const [state, setState] = useState<ListState<T>>({ status: "idle" });
  // Latest-request token: a slower, older response never overwrites a newer one.
  const seq = useRef(0);
  const loading = active && state.status === "idle";

  useEffect(() => {
    if (!loading) return;
    const ctrl = new AbortController();
    const id = ++seq.current;
    loadList<T>(url, key, ctrl.signal)
      .then((items) => {
        if (id === seq.current) setState({ status: "ready", items });
      })
      .catch(() => {
        if (!ctrl.signal.aborted && id === seq.current) setState({ status: "error" });
      });
    return () => ctrl.abort();
  }, [loading, url, key]);

  useEffect(() => {
    const receive = (items: unknown[]) => {
      ++seq.current; // drop any older in-flight response
      setState({ status: "ready", items: items as T[] });
    };
    const peers = mounted.get(url) ?? new Set();
    mounted.set(url, peers.add(receive));
    return () => void peers.delete(receive);
  }, [url]);

  /** Re-fetch after a mutation. Keeps the current items if the refresh fails. */
  const reload = useCallback(async (): Promise<boolean> => {
    const id = ++seq.current;
    try {
      const items = await loadList<T>(url, key);
      if (id === seq.current) mounted.get(url)?.forEach((receive) => receive(items));
      return true;
    } catch {
      return false;
    }
  }, [url, key]);

  /** Back to idle so the load effect runs again. */
  const retry = useCallback(() => setState({ status: "idle" }), []);

  return { state, loading, reload, retry };
}

/** Report a finished mutation as a toast. `undo` adds an UNDO action. */
export function notify(tone: "ok" | "error", text: string, undo?: () => void) {
  if (tone === "error") toast.error(text);
  else toast.success(text, undo ? { duration: 8000, action: { label: "Undo", onClick: undo } } : undefined);
}

function notifyResult(r: Result<unknown>, okText: string, failText: string, refreshed: boolean, undo?: () => void) {
  if (!r.ok) notify("error", `${failText} — ${r.error}`);
  else if (!refreshed) notify("error", `${okText} — refresh failed`);
  else notify("ok", okText, undo);
}

/** Synchronous double-submit guard (QA-15): React state (`busy`) updates one
 * render late, so two clicks in the same tick both pass `disabled`. Wrap an
 * add/submit handler with this to make repeats within a tick no-ops. */
export function useSubmitGuard() {
  const pending = useRef(false);
  return useCallback(async <T,>(fn: () => Promise<T>): Promise<T | null> => {
    if (pending.current) return null;
    pending.current = true;
    try {
      return await fn();
    } finally {
      pending.current = false;
    }
  }, []);
}

/**
 * Busy flag for a section's mutations. On success the section's list (only)
 * is re-fetched and the outcome is toasted; `quiet` skips the success toast.
 * `undo` is offered as an action on that toast.
 */
export function useAction(reload: () => Promise<boolean>) {
  const [busy, setBusy] = useState(false);

  const run = useCallback(
    async <T,>(
      pending: Promise<Result<T>>,
      okText: string,
      failText: string,
      quiet = false,
      undo?: () => void | Promise<void>,
    ): Promise<Result<T>> => {
      setBusy(true);
      const res = await pending;
      const refreshed = res.ok ? await reload() : true;
      setBusy(false);
      if (!(quiet && res.ok && refreshed)) notifyResult(res, okText, failText, refreshed, undo && (() => void undo()));
      return res;
    },
    [reload],
  );

  return { busy, run };
}

export function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}
