"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import type { PublicProvider } from "@/lib/providers";
import { PROVIDER_PRESETS, type ProviderKind } from "@/lib/provider-presets";
import {
  getInitialProvidersState,
  getProvidersState,
  refreshProviders,
  setProvidersState,
  subscribeProviders,
} from "./providers-store";
import { useConfirm } from "@/components/shared/confirm";

export type { PublicProvider };

/** Editable fields of a profile form (apiKey blank = keep the stored key). */
export type ProviderDraft = {
  name: string;
  kind: ProviderKind;
  baseUrl: string;
  apiKey: string;
  model: string;
  embeddingsModel: string;
  imageModel: string;
  videoModel: string;
  visionCapable: boolean;
  toolCapable: boolean;
  reasoningCapable: boolean;
  /** Text while editing (so it can be cleared); validated by draftPayload. */
  contextWindow: string;
};

export function emptyDraft(kind: ProviderKind = "openrouter"): ProviderDraft {
  return {
    name: PROVIDER_PRESETS[kind].label,
    kind,
    baseUrl: PROVIDER_PRESETS[kind].baseUrl,
    apiKey: "",
    model: "",
    embeddingsModel: "",
    imageModel: "",
    videoModel: "",
    visionCapable: false,
    toolCapable: true,
    reasoningCapable: false,
    contextWindow: "8192",
  };
}

export function draftFrom(p: PublicProvider): ProviderDraft {
  return {
    name: p.name,
    kind: p.kind,
    baseUrl: p.baseUrl,
    apiKey: "",
    model: p.model,
    embeddingsModel: p.embeddingsModel,
    imageModel: p.imageModel,
    videoModel: p.videoModel,
    visionCapable: p.visionCapable,
    toolCapable: p.toolCapable,
    reasoningCapable: p.reasoningCapable,
    contextWindow: String(p.contextWindow),
  };
}

/** Changing the kind fills its preset base URL (and name, while untouched). */
export function applyKind(d: ProviderDraft, kind: ProviderKind): ProviderDraft {
  const nameUntouched = !d.name.trim() || d.name === PROVIDER_PRESETS[d.kind].label;
  return {
    ...d,
    kind,
    baseUrl: PROVIDER_PRESETS[kind].baseUrl || d.baseUrl,
    name: nameUntouched ? PROVIDER_PRESETS[kind].label : d.name,
  };
}

type OneBody = { provider?: PublicProvider; error?: string; issues?: Array<{ path?: PropertyKey[]; message?: string }> };

async function body<T>(res: Response): Promise<T | null> {
  return (await res.json().catch(() => null)) as T | null;
}

/** Turns an /api/providers error body into one readable line (zod issues
 * become "field: message"). */
export function errorMessage(b: OneBody | null, fallback: string): string {
  const issues = (b?.issues ?? [])
    .map((i) => [i.path?.map(String).join("."), i.message].filter(Boolean).join(": "))
    .filter(Boolean);
  if (issues.length) return issues.join("; ");
  return b?.error || fallback;
}

/** Validates a draft and builds the request payload. The context window is
 * typed as text so the field can be cleared while editing; it is checked here. */
export function draftPayload(draft: ProviderDraft): { payload: Record<string, unknown> } | { error: string } {
  if (!draft.name.trim()) return { error: "Name is required" };
  const cw = draft.contextWindow.trim();
  const contextWindow = Number(cw);
  if (!/^\d+$/.test(cw) || contextWindow < 512) {
    return { error: "Context window must be a whole number of at least 512 tokens" };
  }
  const payload: Record<string, unknown> = { ...draft, contextWindow };
  if (!draft.apiKey) delete payload.apiKey;
  return { payload };
}

const JSON_HEADERS = { "Content-Type": "application/json" } as const;

/** Provider profiles for Settings and the composer quick-switch: list,
 * create/update, delete, activate, and /models lookup for a draft. Shared by
 * both skins; each skin renders its own markup. State lives in the module
 * store (providers-store.ts), so every mounted instance sees each change. */
export function useProviders() {
  const { providers, activeId, active, error } = useSyncExternalStore(
    subscribeProviders,
    getProvidersState,
    getInitialProvidersState,
  );

  useEffect(() => {
    if (getProvidersState().providers === null) void refreshProviders();
  }, []);

  /** Creates (no id) or updates a profile. Returns an error message or "". */
  const save = useCallback(async (draft: ProviderDraft, id?: number): Promise<string> => {
    const built = draftPayload(draft);
    if ("error" in built) return built.error;
    const payload = id !== undefined ? { ...built.payload, id } : built.payload;
    const res = await fetch("/api/providers", {
      method: id === undefined ? "POST" : "PATCH",
      headers: JSON_HEADERS,
      body: JSON.stringify(payload),
    }).catch(() => null);
    if (!res?.ok) return res ? errorMessage(await body<OneBody>(res), "Save failed") : "Save failed";
    await refreshProviders();
    return "";
  }, []);

  const remove = useCallback(async (id: number): Promise<string> => {
    const res = await fetch("/api/providers", {
      method: "DELETE",
      headers: JSON_HEADERS,
      body: JSON.stringify({ id }),
    }).catch(() => null);
    // Refetch even on failure: a 404 means another view already deleted it.
    await refreshProviders();
    return res?.ok ? "" : "Delete failed";
  }, []);

  /** Switches the active profile; returns it or null. Every instance (chat
   * header included) re-syncs from the refreshed store. */
  const activate = useCallback(async (id: number): Promise<PublicProvider | null> => {
    const res = await fetch("/api/providers", {
      method: "PUT",
      headers: JSON_HEADERS,
      body: JSON.stringify({ activeId: id }),
    }).catch(() => null);
    const b = res?.ok ? await body<OneBody>(res) : null;
    await refreshProviders();
    if (!b?.provider) {
      setProvidersState({ error: "Provider switch failed" });
      return null;
    }
    return b.provider;
  }, []);

  /** Lists /models for a draft (unsaved base URL / key; blank key = stored). */
  const fetchModels = useCallback(async (draft: ProviderDraft, id?: number): Promise<{ models?: string[]; error?: string }> => {
    const res = await fetch("/api/models", {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify({ baseUrl: draft.baseUrl, apiKey: draft.apiKey, kind: draft.kind, ...(id !== undefined ? { providerId: id } : {}) }),
    }).catch(() => null);
    if (!res) return { error: "Failed to list models" };
    const b = await body<{ models?: string[]; error?: string }>(res);
    return res.ok && b?.models ? { models: b.models } : { error: b?.error ?? "Failed to list models" };
  }, []);

  return { providers, activeId, active, error, refresh: refreshProviders, save, remove, activate, fetchModels };
}

type ProvidersApi = ReturnType<typeof useProviders>;

/** Add/edit form state for the Settings profile sections (both skins). */
export function useProviderEditor(api: ProvidersApi) {
  const confirm = useConfirm();
  const [editing, setEditing] = useState<{ id?: number; draft: ProviderDraft } | null>(null);
  const [models, setModels] = useState<string[] | null>(null);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  const open = (id: number | undefined, draft: ProviderDraft) => {
    setEditing({ id, draft });
    setModels(null);
    setStatus("");
  };

  return {
    editing,
    models,
    status,
    busy,
    startAdd: () => open(undefined, emptyDraft()),
    startEdit: (p: PublicProvider) => open(p.id, draftFrom(p)),
    cancel: () => setEditing(null),
    set: <K extends keyof ProviderDraft>(k: K, v: ProviderDraft[K]) =>
      setEditing((e) => (e ? { ...e, draft: { ...e.draft, [k]: v } } : e)),
    setKind: (kind: ProviderKind) => setEditing((e) => (e ? { ...e, draft: applyKind(e.draft, kind) } : e)),
    async fetchModels() {
      if (!editing) return;
      setBusy(true);
      const r = await api.fetchModels(editing.draft, editing.id);
      setBusy(false);
      if (r.models) {
        setModels(r.models);
        setStatus(`${r.models.length} models found`);
      } else {
        setStatus(r.error ?? "Failed to list models");
      }
    },
    async submit() {
      if (!editing) return;
      setBusy(true);
      const err = await api.save(editing.draft, editing.id);
      setBusy(false);
      if (err) setStatus(err);
      else {
        setEditing(null);
        setStatus("Saved");
      }
    },
    async remove(p: PublicProvider) {
      if (!(await confirm({ title: "Delete provider?", body: `The “${p.name}” profile will be removed.`, confirmLabel: "Delete", danger: true }))) return;
      const err = await api.remove(p.id);
      setStatus(err || `Deleted ${p.name}`);
      if (!err && editing?.id === p.id) setEditing(null);
    },
    async activate(p: PublicProvider) {
      const active = await api.activate(p.id);
      setStatus(active ? `Active: ${active.name}` : "Provider switch failed");
    },
  };
}
