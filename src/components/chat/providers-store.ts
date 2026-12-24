import type { PublicProvider } from "@/lib/providers";

/** The resolved active provider: a profile, or the legacy settings (id null). */
export type ActiveProviderInfo = {
  id: number | null;
  name: string;
  model: string;
  visionCapable: boolean;
  toolCapable: boolean;
};

export type ProvidersState = {
  /** null until the first load finishes. */
  providers: PublicProvider[] | null;
  activeId: number | null;
  active: ActiveProviderInfo | null;
  error: string;
};

type ListBody = {
  providers?: PublicProvider[];
  activeId?: number | null;
  active?: ActiveProviderInfo;
  error?: string;
};

const INITIAL: ProvidersState = { providers: null, activeId: null, active: null, error: "" };

/** Module-level store shared by every useProviders instance. The shell keeps the
 * chat header and Settings mounted at once, so a profile added, activated or
 * deleted in one must reach the other without a reload. Pure (no React). */
let state: ProvidersState = INITIAL;
const listeners = new Set<() => void>();
let inflight: Promise<void> | null = null;

export function getProvidersState(): ProvidersState {
  return state;
}

export function getInitialProvidersState(): ProvidersState {
  return INITIAL;
}

export function setProvidersState(patch: Partial<ProvidersState>): void {
  state = { ...state, ...patch };
  for (const fn of listeners) fn();
}

export function subscribeProviders(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Refetch /api/providers into the store. Concurrent calls share one request. */
export function refreshProviders(fetchImpl: typeof fetch = fetch): Promise<void> {
  inflight ??= (async () => {
    try {
      const res = await fetchImpl("/api/providers");
      const b = (await res.json().catch(() => null)) as ListBody | null;
      if (!res.ok || !b?.providers) throw new Error(b?.error ?? `Failed to load providers (${res.status})`);
      setProvidersState({ providers: b.providers, activeId: b.activeId ?? null, active: b.active ?? null, error: "" });
    } catch (err) {
      setProvidersState({
        providers: state.providers ?? [],
        error: err instanceof Error ? err.message : "Failed to load providers",
      });
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

function activeKey(a: ActiveProviderInfo | null): string {
  return a ? JSON.stringify([a.id, a.model, a.visionCapable]) : "";
}

/** Calls `onChange` whenever the active provider (id, model or vision flag)
 * changes after the first load — e.g. switched or edited in Settings. The
 * first load only records the baseline: the server-rendered page already
 * shows it. Returns the unsubscribe function. */
export function watchActiveProvider(onChange: (active: ActiveProviderInfo) => void): () => void {
  let last: string | null = state.active ? activeKey(state.active) : null;
  return subscribeProviders(() => {
    const a = state.active;
    if (!a) return;
    const key = activeKey(a);
    if (last === null) {
      last = key;
      return;
    }
    if (key === last) return;
    last = key;
    onChange(a);
  });
}

/** Test-only: reset the module state between cases. */
export function resetProvidersStore(): void {
  state = INITIAL;
  listeners.clear();
  inflight = null;
}
