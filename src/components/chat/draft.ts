import { useSyncExternalStore } from "react";

/** The unsent message. It lives outside React state so a keypress redraws only
 * the message box, not the whole app with every reply in the transcript. */
export function createDraft() {
  let text = "";
  const listeners = new Set<() => void>();
  return {
    get: () => text,
    set: (next: string) => {
      text = next;
      listeners.forEach((l) => l());
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

export type Draft = ReturnType<typeof createDraft>;

export const useDraft = (draft: Draft) => useSyncExternalStore(draft.subscribe, draft.get, draft.get);
