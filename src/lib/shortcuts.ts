/* Keyboard shortcuts for the chat composer / app shell. Pure mapping so it
 * can be unit-tested; useShortcuts wires it to window keydown. */

export type ShortcutAction = "send" | "newline" | "new_chat" | "focus_composer" | "edit_last" | "stop" | null;

export type KeyLike = {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
  isComposing?: boolean;
};

export function shortcutFor(
  e: KeyLike,
  ctx: { inComposer: boolean; composerEmpty: boolean; streaming: boolean },
): ShortcutAction {
  if (e.isComposing) return null;
  const mod = !!(e.ctrlKey || e.metaKey);
  if (mod && e.key.toLowerCase() === "k") return "new_chat";
  if (mod && e.key === "/") return "focus_composer";
  if (e.key === "Escape" && ctx.streaming) return "stop";
  if (ctx.inComposer && e.key === "Enter" && !e.altKey) return e.shiftKey ? "newline" : "send";
  if (ctx.inComposer && e.key === "ArrowUp" && ctx.composerEmpty && !mod && !e.shiftKey) return "edit_last";
  return null;
}
