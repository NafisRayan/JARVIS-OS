"use client";

import { useState } from "react";
import type { UIMessage } from "ai";
import { Paperclip } from "lucide-react";
import { attachmentName, isAttachmentText, MessageActions } from "@/components/chat/parity/ChatExtras";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { firstText } from "@/lib/chat-sessions";

type Props = {
  message: UIMessage;
  streaming: boolean;
  /** Replaces this message and everything after it with the edited text. */
  onEdit: (id: string, text: string) => void;
  onDelete: (id: string) => void;
};

/** User turn: attachments, bubble and actions. Editing swaps the bubble for an
 * editor; nothing is lost until the edit is sent. */
export function UserMessage({ message: m, streaming, onEdit, onDelete }: Props) {
  const [draft, setDraft] = useState<string | null>(null);
  const text = firstText(m);
  const files = m.parts.filter((x): x is { type: "text"; text: string } => x.type === "text" && isAttachmentText(x.text));

  function save() {
    if (!draft?.trim() || streaming) return;
    setDraft(null);
    onEdit(m.id, draft);
  }

  return (
    <div className="group flex flex-col items-end gap-2">
      {files.map((f, i) => (
        <Badge key={`f${i}`} variant="secondary" className="max-w-full">
          <Paperclip aria-hidden />
          <span className="truncate">{attachmentName(f.text)}</span>
        </Badge>
      ))}
      {m.parts.map((part, i) =>
        part.type === "file" && part.mediaType.startsWith("image/") ? (
          // User attachments are data URLs: next/image can't optimize them.
          // eslint-disable-next-line @next/next/no-img-element
          <img key={i} src={part.url} alt="Attachment" className="w-[200px] max-w-[60%] rounded-lg border" />
        ) : null,
      )}
      {draft !== null ? (
        <div className="grid w-full max-w-[85%] gap-2">
          <Textarea
            autoFocus
            aria-label="Edit message"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") setDraft(null);
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                save();
              }
            }}
          />
          <p className="text-sm text-muted-foreground">Sending replaces this message and the replies after it.</p>
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setDraft(null)}>
              Cancel
            </Button>
            <Button size="sm" onClick={save} disabled={!draft.trim() || streaming}>
              Send
            </Button>
          </div>
        </div>
      ) : (
        <>
          {text && (
            <p className="max-w-[85%] rounded-lg bg-primary px-4 py-2 text-sm leading-relaxed break-words whitespace-pre-wrap text-primary-foreground">
              {text}
            </p>
          )}
          {/* Revealed on hover; always visible on touch, which has none. */}
          <div className="transition-opacity group-hover:opacity-100 focus-within:opacity-100 has-[[aria-expanded=true]]:opacity-100 [@media(hover:hover)]:opacity-0">
            <MessageActions message={m} streaming={streaming} onEdit={() => setDraft(text)} onDelete={() => onDelete(m.id)} />
          </div>
        </>
      )}
    </div>
  );
}
