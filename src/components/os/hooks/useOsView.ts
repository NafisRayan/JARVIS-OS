"use client";

import { useCallback, useSyncExternalStore } from "react";

export type OsView = "tools" | "chat" | "code" | "data" | "settings";

export const OS_VIEWS: ReadonlyArray<{ id: OsView; label: string }> = [
  { id: "tools", label: "Tools" },
  { id: "chat", label: "Chat" },
  { id: "code", label: "Code" },
  // Data is reachable from the tools-view header link, not the pill.
  { id: "settings", label: "Settings" },
];

/** Legacy hash names from the first /phantom build. */
const ALIASES: Record<string, OsView> = { work: "tools", about: "chat" };

export function parseView(hash: string): OsView {
  const name = hash.replace(/^#\/?/, "").split("?")[0];
  if (name === "tools" || name === "chat" || name === "code" || name === "data" || name === "settings") return name;
  return ALIASES[name] ?? "tools";
}

function subscribe(onChange: () => void) {
  addEventListener("hashchange", onChange);
  return () => removeEventListener("hashchange", onChange);
}

/** Active /os view, kept in the URL hash (#/tools, #/chat, #/data, #/settings) so
 * views are linkable and the back button works, without remounting the
 * chat or the WebGL grid. */
export function useOsView(): [OsView, (view: OsView) => void] {
  const view = useSyncExternalStore(
    subscribe,
    () => parseView(location.hash),
    () => "tools" as const,
  );
  const setView = useCallback((next: OsView) => {
    location.hash = `#/${next}`;
  }, []);
  return [view, setView];
}
