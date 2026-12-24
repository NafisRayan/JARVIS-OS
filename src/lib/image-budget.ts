import type { UIMessage } from "ai";
import { isImagePart } from "@/lib/chat-sessions";

/** Characters of inline image data allowed per request. Vercel rejects bodies
 * over 4.5 MB; this leaves room for a long text transcript. */
export const IMAGE_BUDGET = 3_000_000;

const OMITTED = { type: "text" as const, text: "[An earlier photo was left out of this request to keep it small]" };

/** A trimmed message as it may be stored: without the note, which would
 * otherwise show up as something the user typed. Null when nothing is left (a
 * photo-only message), so a later request that still has the photo can save it. */
export function withoutOmittedNotes(m: UIMessage): UIMessage | null {
  const parts = m.parts.filter((p) => !(p.type === "text" && p.text === OMITTED.text));
  if (parts.length === m.parts.length) return m;
  return parts.length ? { ...m, parts } : null;
}

/** The transcript as sent to the server. Every message carries the whole chat,
 * so once its photos outgrow the budget the oldest are replaced by a note. The
 * latest turn always keeps its own. Stored and on-screen messages are
 * untouched: the server keeps the copy it already has. */
export function fitImages(messages: UIMessage[], budget = IMAGE_BUDGET): UIMessage[] {
  const latest = messages.findLast((m) => m.role === "user");
  let left = budget;
  let full = false;
  const out = messages.toReversed().map((m) => {
    if (!m.parts.some(isImagePart)) return m;
    let changed = false;
    const parts = m.parts.toReversed().map((p) => {
      if (!isImagePart(p) || !("url" in p) || !p.url.startsWith("data:")) return p;
      left -= p.url.length;
      if (m === latest) return p;
      // Once one is dropped, drop everything older: gaps would confuse.
      full ||= left < 0;
      if (!full) return p;
      changed = true;
      return OMITTED;
    });
    return changed ? { ...m, parts: parts.toReversed() } : m;
  });
  return out.toReversed();
}
