import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type { PublicSettings } from "@/lib/settings";
import { JSON_HEADERS, getJson, useResource } from "./api";

type Secret = "apiKey" | "sttApiKey" | "searchApiKey";

/** Secrets are write-only: GET returns "" plus the `*Set` flags, so these
 * three hold only what the user is typing. */
export type SettingsValues = Omit<PublicSettings, Secret> & Record<Secret, string> & { telegramConfigured?: boolean };

const SECRETS: readonly string[] = ["apiKey", "sttApiKey", "searchApiKey"] satisfies Secret[];
const TOAST = "settings-save";
const MAX_FEEDS = 100;

const loadSettings = (signal?: AbortSignal) => getJson<SettingsValues>("/api/settings", signal);

const parseFeeds = (text: string) =>
  text
    .split("\n")
    .map((f) => f.trim())
    .filter(Boolean);

/** The settings row, shared by both settings views.
 *
 * `set` autosaves: it PUTs only the changed fields, 700 ms after the last edit.
 * `patch` saves at once (selects and switches) and tells the running app. */
export function useSettingsForm(active: boolean) {
  const { state, data: values, reload, retry, update } = useResource(loadSettings, active);
  const pending = useRef<Partial<SettingsValues>>({});
  const inFlight = useRef(0);
  const saveTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => clearTimeout(saveTimer.current), []);

  /** Server truth is merged back, except into fields edited since. */
  const send = useCallback(
    async (body: Partial<SettingsValues>): Promise<boolean> => {
      inFlight.current++;
      toast.loading("Saving…", { id: TOAST });
      try {
        const res = await fetch("/api/settings", { method: "PUT", headers: JSON_HEADERS, body: JSON.stringify(body) });
        if (!res.ok) {
          toast.error(`Save failed (${res.status}) — retype the change`, { id: TOAST, duration: Infinity, closeButton: true });
          return false;
        }
        const saved = (await res.json()) as SettingsValues;
        update((v) => {
          const merged: Record<string, unknown> = { ...v };
          for (const k of Object.keys(body) as (keyof SettingsValues)[]) {
            if (Object.is(v[k], body[k])) merged[k] = saved[k];
          }
          merged.apiKeySet = saved.apiKeySet;
          merged.sttApiKeySet = saved.sttApiKeySet;
          merged.searchApiKeySet = saved.searchApiKeySet;
          return merged as SettingsValues;
        });
        toast.success("Saved", { id: TOAST, duration: 3000, closeButton: false });
        return true;
      } catch {
        toast.error("Save failed — network error", { id: TOAST, duration: Infinity, closeButton: true });
        return false;
      } finally {
        inFlight.current--;
      }
    },
    [update],
  );

  const set = useCallback(
    <K extends keyof SettingsValues>(k: K, v: SettingsValues[K]) => {
      update((s) => ({ ...s, [k]: v }));
      pending.current[k] = v;
      clearTimeout(saveTimer.current);
      saveTimer.current = window.setTimeout(() => {
        // Empty key fields are skipped: the stored secret stays.
        const body = Object.fromEntries(Object.entries(pending.current).filter(([key, val]) => val || !SECRETS.includes(key)));
        pending.current = {};
        if (Object.keys(body).length) void send(body);
      }, 700);
    },
    [send, update],
  );

  const patch = useCallback(
    async (p: Partial<SettingsValues>): Promise<boolean> => {
      update((s) => ({ ...s, ...p }));
      const ok = await send(p);
      if (ok) window.dispatchEvent(new CustomEvent("jarvis:settings", { detail: p }));
      return ok;
    },
    [send, update],
  );

  /** Pick up changes made elsewhere (chat header, onboarding), unless an edit
   * is waiting or being saved. */
  const refresh = useCallback(() => {
    if (!inFlight.current && !Object.keys(pending.current).length) void reload();
  }, [reload]);

  // The feed text stays as typed (blank lines, half a URL) until blur; only
  // the parsed list is saved. null = show the saved list.
  const [feedsDraft, setFeedsDraft] = useState<string | null>(null);
  const feedCount = parseFeeds(feedsDraft ?? "").length;
  const feeds = {
    text: feedsDraft ?? values?.rssFeeds.join("\n") ?? "",
    error: feedCount > MAX_FEEDS ? `Too many feeds (max ${MAX_FEEDS}) — not saved` : "",
    onChange(text: string) {
      setFeedsDraft(text);
      const list = parseFeeds(text);
      if (list.length <= MAX_FEEDS) set("rssFeeds", list);
    },
    onBlur() {
      if (feedCount <= MAX_FEEDS) setFeedsDraft(null);
    },
  };

  return { status: state.status, values, set, patch, refresh, retry, feeds };
}

export type SettingsForm = Omit<ReturnType<typeof useSettingsForm>, "values" | "status" | "retry"> & { values: SettingsValues };
