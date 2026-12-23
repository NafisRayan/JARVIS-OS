import { useCallback, useEffect, useRef, useState } from "react";
import type { ListState } from "@/lib/data-api";

export const JSON_HEADERS = { "Content-Type": "application/json" } as const;

export const SAVED_KEY = "•••••••• saved — type to replace";

/** Parse a JSON body, tolerating empty / non-JSON responses. */
export async function readJson<T>(res: Response): Promise<T | null> {
  return (await res.json().catch(() => null)) as T | null;
}

/** Pull `error` out of an API error body, or fall back. */
export function errorText(body: { error?: string } | null, fallback: string): string {
  return body?.error ?? fallback;
}

/** GET a JSON body; HTTP errors and unparsable bodies throw. */
export async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, { signal });
  const body = await readJson<T & { error?: string }>(res);
  if (!res.ok || !body) throw new Error(errorText(body, `HTTP ${res.status}`));
  return body;
}

export type Resource<T> = { status: "idle" } | { status: "error" } | { status: "ready"; data: T };

/**
 * One section's data: fetched the first time the view is active, re-fetched on
 * demand. Loading is derived (`active` + idle), so the effect never sets state
 * synchronously. `load` must be a stable (module-level) function.
 */
export function useResource<T>(load: (signal?: AbortSignal) => Promise<T>, active: boolean) {
  const [state, setState] = useState<Resource<T>>({ status: "idle" });
  // Latest-request token: a slower, older response never overwrites a newer
  // one, nor a local change made while it was in flight.
  const seq = useRef(0);
  const loading = active && state.status === "idle";

  useEffect(() => {
    if (!loading) return;
    const ctrl = new AbortController();
    const id = ++seq.current;
    load(ctrl.signal)
      .then((data) => {
        if (id === seq.current) setState({ status: "ready", data });
      })
      .catch(() => {
        if (!ctrl.signal.aborted && id === seq.current) setState({ status: "error" });
      });
    return () => ctrl.abort();
  }, [loading, load]);

  /** Re-fetch; keeps the current data if that fails. No-op before the first load. */
  const reload = useCallback(async (): Promise<boolean> => {
    if (state.status === "idle") return true;
    const id = ++seq.current;
    try {
      const data = await load();
      if (id === seq.current) setState({ status: "ready", data });
      return true;
    } catch {
      return false;
    }
  }, [load, state.status]);

  /** Back to idle so the load effect runs again. */
  const retry = useCallback(() => setState({ status: "idle" }), []);

  /** Change the loaded data locally. */
  const update = useCallback((fn: (data: T) => T) => {
    seq.current++;
    setState((s) => (s.status === "ready" ? { status: "ready", data: fn(s.data) } : s));
  }, []);

  return { state, data: state.status === "ready" ? state.data : null, loading, reload, retry, update };
}

/** Narrow a resource to the list that `ListBody` renders. */
export function listOf<T, I>(state: Resource<T>, pick: (data: T) => I[]): ListState<I> {
  return state.status === "ready" ? { status: "ready", items: pick(state.data) } : state;
}
