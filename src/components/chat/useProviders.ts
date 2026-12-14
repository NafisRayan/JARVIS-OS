"use client";

import { useCallback, useEffect, useState } from "react";
import type { PublicProvider } from "@/lib/providers";
import { PROVIDER_PRESETS, type ProviderKind } from "@/lib/provider-presets";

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
  contextWindow: number;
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
    contextWindow: 8192,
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
    contextWindow: p.contextWindow,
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

type ListBody = { providers?: PublicProvider[]; activeId?: number | null; error?: string };
type OneBody = { provider?: PublicProvider; error?: string };

async function body<T>(res: Response): Promise<T | null> {
  return (await res.json().catch(() => null)) as T | null;
}

const JSON_HEADERS = { "Content-Type": "application/json" } as const;

/** Provider profiles for Settings and the composer quick-switch: list,
 * create/update, delete, activate, and /models lookup for a draft. Shared by
 * both skins; each skin renders its own markup. */
export function useProviders(enabled = true) {
  const [providers, setProviders] = useState<PublicProvider[] | null>(null);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/providers");
      const b = await body<ListBody>(res);
      if (!res.ok || !b?.providers) throw new Error(b?.error ?? `Failed to load providers (${res.status})`);
      setProviders(b.providers);
      setActiveId(b.activeId ?? null);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load providers");
      setProviders((p) => p ?? []);
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    // Initial load; refresh() only sets state after the fetch resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
  }, [enabled, refresh]);

  /** Creates (no id) or updates a profile. Returns an error message or "". */
  const save = useCallback(
    async (draft: ProviderDraft, id?: number): Promise<string> => {
      const payload: Record<string, unknown> = { ...draft };
      if (!draft.apiKey) delete payload.apiKey;
      if (id !== undefined) payload.id = id;
      const res = await fetch("/api/providers", {
        method: id === undefined ? "POST" : "PATCH",
        headers: JSON_HEADERS,
        body: JSON.stringify(payload),
      }).catch(() => null);
      if (!res?.ok) return (res && (await body<OneBody>(res))?.error) || "Save failed";
      await refresh();
      return "";
    },
    [refresh],
  );

  const remove = useCallback(
    async (id: number): Promise<string> => {
      const res = await fetch("/api/providers", {
        method: "DELETE",
        headers: JSON_HEADERS,
        body: JSON.stringify({ id }),
      }).catch(() => null);
      if (!res?.ok) return "Delete failed";
      await refresh();
      return "";
    },
    [refresh],
  );

  /** Switches the active profile; returns it (for the composer) or null. */
  const activate = useCallback(async (id: number): Promise<PublicProvider | null> => {
    const res = await fetch("/api/providers", {
      method: "PUT",
      headers: JSON_HEADERS,
      body: JSON.stringify({ activeId: id }),
    }).catch(() => null);
    const b = res?.ok ? await body<OneBody>(res) : null;
    if (!b?.provider) {
      setError("Provider switch failed");
      return null;
    }
    setActiveId(id);
    setProviders((list) => list?.map((p) => ({ ...p, active: p.id === id })) ?? list);
    setError("");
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

  return { providers, activeId, error, refresh, save, remove, activate, fetchModels };
}

type ProvidersApi = ReturnType<typeof useProviders>;

/** Add/edit form state for the Settings profile sections (both skins). */
export function useProviderEditor(api: ProvidersApi) {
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
      if (!editing.draft.name.trim()) {
        setStatus("Name is required");
        return;
      }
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
      if (!window.confirm(`Delete the “${p.name}” profile?`)) return;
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
