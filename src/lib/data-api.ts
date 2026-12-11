"use client";

import { useCallback, useEffect, useRef, useState } from "react";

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

  /** Re-fetch after a mutation. Keeps the current items if the refresh fails. */
  const reload = useCallback(async (): Promise<boolean> => {
    const id = ++seq.current;
    try {
      const items = await loadList<T>(url, key);
      if (id === seq.current) setState({ status: "ready", items });
      return true;
    } catch {
      return false;
    }
  }, [url, key]);

  /** Back to idle so the load effect runs again. */
  const retry = useCallback(() => setState({ status: "idle" }), []);

  return { state, loading, reload, retry };
}

export type Flash = { tone: "ok" | "error"; text: string; undo?: () => void } | null;

/** Message for a finished mutation, noting a failed follow-up refresh. */
export function flashFor(r: Result<unknown>, okText: string, failText: string, refreshed = true): Flash {
  if (!r.ok) return { tone: "error", text: `${failText} — ${r.error}` };
  return refreshed ? { tone: "ok", text: okText } : { tone: "error", text: `${okText} — refresh failed` };
}

/**
 * Busy flag + status line for a section's mutations. On success the section's
 * list (only) is re-fetched; `quiet` skips the success message. A successful
 * flash shows for 8s (so its UNDO doesn't linger forever) and may carry an
 * `undo` action rendered by FlashLine.
 */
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

export function useAction(reload: () => Promise<boolean>) {
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState<Flash>(null);
  const flashTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => clearTimeout(flashTimer.current), []);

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
      if (quiet && res.ok && refreshed) {
        setFlash(null);
        return res;
      }
      const next = flashFor(res, okText, failText, refreshed);
      if (next?.tone === "ok" && undo) {
        next.undo = () => void Promise.resolve(undo()).then(() => setFlash(null));
      }
      setFlash(next);
      clearTimeout(flashTimer.current);
      flashTimer.current = window.setTimeout(() => setFlash(null), 8000);
      return res;
    },
    [reload],
  );

  return { busy, flash, setFlash, run };
}

export function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}
