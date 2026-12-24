"use client";

import { useCallback, useSyncExternalStore } from "react";

export type AppView = "tools" | "chat" | "code" | "browser" | "data" | "settings";

export const NAV_VIEWS: ReadonlyArray<{ id: AppView; label: string }> = [
  { id: "tools", label: "Tools" },
  { id: "chat", label: "Chat" },
  { id: "code", label: "Code" },
  { id: "browser", label: "Browser" },
  // Data and Settings are reachable from the tools-view header links, not the pill.
];

/** Legacy hash names from the first /phantom build. */
const ALIASES: Record<string, AppView> = { work: "tools", about: "chat" };

export function parseView(hash: string): AppView {
  const name = hash.replace(/^#\/?/, "").split("?")[0];
  if (name === "tools" || name === "chat" || name === "code" || name === "browser" || name === "data" || name === "settings") return name;
  return ALIASES[name] ?? "tools";
}

function subscribe(onChange: () => void) {
  addEventListener("hashchange", onChange);
  return () => removeEventListener("hashchange", onChange);
}

/** Active view, kept in the URL hash (#/tools, #/chat, #/data, #/settings) so
 * views are linkable and the back button works, without remounting the
 * chat or the WebGL grid. */
export function useView(): [AppView, (view: AppView) => void] {
  const view = useSyncExternalStore(
    subscribe,
    () => parseView(location.hash),
    () => "tools" as const,
  );
  const setView = useCallback((next: AppView) => {
    location.hash = `#/${next}`;
  }, []);
  return [view, setView];
}
