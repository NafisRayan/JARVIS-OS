import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type { PublicSettings } from "@/lib/settings";
import { JSON_HEADERS, getJson, useResource } from "./api";

type Secret = "apiKey" | "sttApiKey" | "searchApiKey";

/** Secrets are write-only: GET returns "" plus the `*Set` flags, so these
 * three hold only what the user is typing. */
export type SettingsValues = Omit<PublicSettings, Secret> & Record<Secret, string> & { telegramConfigured?: boolean };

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
 * `patch` saves at once (selects and switches) and tells the running app.
 * Keys never autosave: a saved key clears its field, so a pause while typing
 * would store half of it and then overwrite that with the other half. Use
 * `typeSecret` while typing and `saveSecret` when the field is done. */
export function useSettingsForm(active: boolean) {
  const { state, data: values, reload, retry, update } = useResource(loadSettings, active);
  const pending = useRef<Partial<SettingsValues>>({});
  const inFlight = useRef(0);
  /** Keys being typed, and the value each one is currently saving. */
  const typed = useRef<Partial<Record<Secret, string>>>({});
  const saving = useRef<Partial<Record<Secret, string>>>({});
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
    <K extends Exclude<keyof SettingsValues, Secret>>(k: K, v: SettingsValues[K]) => {
      update((s) => ({ ...s, [k]: v }));
      pending.current[k] = v;
      clearTimeout(saveTimer.current);
      saveTimer.current = window.setTimeout(() => {
        const body = pending.current;
        pending.current = {};
        void send(body);
      }, 700);
    },
    [send, update],
  );

  const typeSecret = useCallback(
    (k: Secret, v: string) => {
      update((s) => ({ ...s, [k]: v }));
      if (v) typed.current[k] = v;
      else delete typed.current[k];
    },
    [update],
  );

  /** An empty field is skipped: the stored key stays. After a failed save the
   * text is still in the field, so leaving it again retries. */
  const saveSecret = useCallback(
    async (k: Secret) => {
      const v = typed.current[k]?.trim();
      if (!v || saving.current[k] === v) return;
      const raw = typed.current[k];
      saving.current[k] = v;
      const ok = await send({ [k]: v });
      if (saving.current[k] === v) delete saving.current[k];
      if (!ok || typed.current[k] !== raw) return; // failed, or edited meanwhile
      delete typed.current[k];
      update((s) => ({ ...s, [k]: "" }));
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
    if (!inFlight.current && !Object.keys(pending.current).length && !Object.keys(typed.current).length) void reload();
  }, [reload]);

  // The feed list saves when the field is left, never mid-URL. null = show the
  // saved list.
  const [feedsDraft, setFeedsDraft] = useState<string | null>(null);
  const feedCount = parseFeeds(feedsDraft ?? "").length;
  const feeds = {
    text: feedsDraft ?? values?.rssFeeds.join("\n") ?? "",
    error: feedCount > MAX_FEEDS ? `Too many feeds (max ${MAX_FEEDS}) — not saved` : "",
    onChange: setFeedsDraft,
    async onBlur() {
      if (feedsDraft === null || feedCount > MAX_FEEDS) return;
      const list = parseFeeds(feedsDraft);
      if (list.join("\n") !== values?.rssFeeds.join("\n") && !(await send({ rssFeeds: list }))) return; // keep the text
      update((s) => ({ ...s, rssFeeds: list }));
      setFeedsDraft((d) => (d === feedsDraft ? null : d));
    },
  };

  // Closing the tab fires no blur and cancels the autosave timer, so send what
  // is still waiting. Half-typed keys are left out on purpose.
  const flush = useRef(() => {});
  useEffect(() => {
    flush.current = () => {
      const body: Partial<SettingsValues> = { ...pending.current };
      if (feedsDraft !== null && feedCount <= MAX_FEEDS) body.rssFeeds = parseFeeds(feedsDraft);
      if (!Object.keys(body).length) return;
      pending.current = {};
      clearTimeout(saveTimer.current);
      void fetch("/api/settings", { method: "PUT", headers: JSON_HEADERS, body: JSON.stringify(body), keepalive: true }).catch(() => {});
    };
  });
  useEffect(() => {
    const onHide = () => flush.current();
    addEventListener("pagehide", onHide);
    return () => removeEventListener("pagehide", onHide);
  }, []);

  return { status: state.status, values, set, typeSecret, saveSecret, patch, refresh, retry, feeds };
}

export type SettingsForm = Omit<ReturnType<typeof useSettingsForm>, "values" | "status" | "retry"> & { values: SettingsValues };
