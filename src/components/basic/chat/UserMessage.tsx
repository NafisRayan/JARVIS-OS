"use client";

import { Check, Copy, Paperclip, Pencil } from "lucide-react";
import type { UIMessage } from "ai";
import { attachmentName, isAttachmentText } from "@/components/chat/parity/ChatExtras";
import { IconButton } from "@/components/shared/kit";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { firstText } from "@/lib/chat-sessions";
import { cn } from "@/lib/cn";

export type Editing = { id: string; text: string } | null;

type Props = {
  message: UIMessage;
  streaming: boolean;
  /** Only the latest user turn offers copy/edit. */
  showActions: boolean;
  editing: Editing;
  setEditing: (e: Editing) => void;
  saveEdit: (id: string, text: string) => void;
  copy: (id: string, text: string) => void;
  copied: boolean;
};

/** User turn: attachments, bubble, and copy/edit; swaps to an editor while editing. */
export function UserMessage({ message: m, streaming, showActions, editing, setEditing, saveEdit, copy, copied }: Props) {
  const text = firstText(m);

  if (editing?.id === m.id) {
    return (
      <div className="ml-auto grid w-full max-w-[85%] gap-2">
        <Textarea
          autoFocus
          aria-label="Edit message"
          value={editing.text}
          onChange={(e) => setEditing({ id: m.id, text: e.target.value })}
          rows={2}
        />
        <div className="flex justify-end gap-2">
          <Button variant="outline" size="sm" onClick={() => setEditing(null)}>
            Cancel
          </Button>
          <Button size="sm" onClick={() => saveEdit(m.id, editing.text)} disabled={!editing.text.trim()}>
            Send
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-end gap-1">
      {/* Attachments render on their own above the text bubble */}
      {m.parts
        .filter((part): part is { type: "file"; mediaType: string; url: string } => part.type === "file")
        .map((part, fi) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={fi} src={part.url} alt="Attached" className="max-h-72 max-w-[85%] rounded-lg object-contain" />
        ))}
      {m.parts
        .filter((part): part is { type: "text"; text: string } => part.type === "text" && isAttachmentText(part.text))
        .map((part, fi) => (
          <Badge key={`att${fi}`} variant="outline" className="max-w-[85%]">
            <Paperclip aria-hidden />
            <span className="truncate">{attachmentName(part.text)}</span>
          </Badge>
        ))}
      {text.trim() && (
        <div className="max-w-[85%] rounded-lg bg-primary px-4 py-2 break-words whitespace-pre-wrap text-primary-foreground">{text}</div>
      )}
      <div className={cn("flex items-center gap-1", !showActions && "invisible")}>
        <IconButton
          label="Copy message"
          size="icon-sm"
          onClick={() => copy(m.id, text)}
          // Nothing to copy on an image-only message; keep the button in-flow.
          className={text.trim() ? undefined : "invisible"}
        >
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
        </IconButton>
        <IconButton label="Edit message" size="icon-sm" onClick={() => setEditing({ id: m.id, text })} disabled={streaming}>
          <Pencil aria-hidden />
        </IconButton>
      </div>
    </div>
  );
}
