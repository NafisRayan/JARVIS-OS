"use client";

import { useState } from "react";
import { ArrowUp, Mic, Paperclip, Square, X } from "lucide-react";
import type { AgentMode } from "@/lib/jarvis-agent";
import { cn } from "@/lib/cn";
import {
  ATTACHMENT_ACCEPT,
  AttachmentChips,
  ContextPicker,
  FileIconButton,
  GenerationParamsButton,
  QueueChips,
  readAsDataUrl,
  uploadAttachment,
  type Attachment,
} from "@/components/chat/parity/ChatExtras";
import { IconButton, SegmentedTabs } from "@/components/shared/kit";
import { Textarea } from "@/components/ui/textarea";
import type { JarvisChat } from "./useJarvisChat";

const MODES: ReadonlyArray<{ id: AgentMode; label: string }> = [
  { id: "chat", label: "Chat" },
  { id: "research", label: "Research" },
];

type Props = {
  chat: JarvisChat;
  /** Extra bottom room when the floating pill nav sits over the composer. */
  clearNav: boolean;
  /** Image attach is only offered when the model can actually see images. */
  visionCapable: boolean;
};

/** Directive input, mode switch, image attach, mic, send/stop. */
export function Composer({ chat, clearNav, visionCapable }: Props) {
  const [uploadErr, setUploadErr] = useState("");
  const { voice } = chat;
  // While a reply streams, typed messages queue (sent in order afterwards).
  const canSend = chat.input.trim().length > 0 || ((chat.image !== null || chat.attachments.length > 0) && !chat.streaming);
  const submit = () => {
    if (canSend) chat.send(chat.input, chat.image);
  };

  async function attach(files: File[]) {
    setUploadErr("");
    // Single image slot: a multi-image drop keeps only the first —
    // say so instead of silently discarding the rest.
    if (files.filter((f) => f.type.startsWith("image/")).length > 1) {
      setUploadErr(visionCapable ? "One image at a time — kept the first." : "Active model doesn't support images");
    }
    const nextAttachments: Attachment[] = [];
    let keptFirstImage = false;
    try {
      for (const f of files) {
        if (f.type.startsWith("image/")) {
          if (keptFirstImage) continue;
          keptFirstImage = true;
          if (visionCapable) chat.setImage(await readAsDataUrl(f));
          else setUploadErr("Active model doesn't support images");
        } else {
          nextAttachments.push(await uploadAttachment(f));
        }
      }
      if (nextAttachments.length) chat.setAttachments([...chat.attachments, ...nextAttachments]);
    } catch (err) {
      setUploadErr(err instanceof Error ? err.message : "Upload failed");
    }
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className={cn(
        "px-4 pt-2 lg:px-6",
        // phones: always clear the bottom-center nav; lg: only when not docked in the sidebar
        "pb-[calc(96px+env(safe-area-inset-bottom))] sm:pb-[calc(116px+env(safe-area-inset-bottom))]",
        clearNav ? "lg:pb-[120px]" : "lg:pb-14",
      )}
    >
      <div className="mx-auto flex max-w-3xl flex-col gap-2">
        <QueueChips queue={chat.queue.queue} onClear={chat.queue.clear} />
        <AttachmentChips items={chat.attachments} onRemove={(i) => chat.setAttachments(chat.attachments.filter((_, k) => k !== i))} />
        {chat.image && (
          <div className="flex items-start gap-1">
            {/* Local data URL preview — nothing for next/image to optimize. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={chat.image} alt="Attached image" className="size-24 rounded-md border object-cover" />
            <IconButton label="Remove image" size="icon-xs" onClick={() => chat.setImage(null)}>
              <X />
            </IconButton>
          </div>
        )}
        {uploadErr && (
          <p role="alert" className="text-sm text-destructive">
            {uploadErr}
          </p>
        )}

        <div className="flex flex-col gap-1 rounded-lg border border-input p-2 shadow-xs transition-[color,box-shadow] focus-within:border-ring dark:bg-input/30">
          {/* The surrounding box is the field: the textarea itself is borderless. */}
          <Textarea
            rows={2}
            value={voice.listening ? voice.interim : chat.input}
            onChange={(e) => chat.setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                submit();
              }
            }}
            placeholder={voice.listening ? "Listening…" : "Type a message"}
            aria-label="Message"
            className="max-h-[180px] resize-none border-0 bg-transparent shadow-none focus-visible:ring-0 dark:bg-transparent"
          />

          <div className="flex items-center gap-1">
            <SegmentedTabs items={MODES} active={chat.mode} onSelect={chat.setMode} aria-label="Mode" />
            <FileIconButton label="Upload image or file" icon={Paperclip} accept={`image/*,${ATTACHMENT_ACCEPT}`} multiple onFiles={attach} />
            <ContextPicker className="hidden md:inline-flex" />
            <div className="ml-auto flex shrink-0 items-center gap-1">
              <GenerationParamsButton />
              {voice.supported && (
                <IconButton
                  label={voice.listening ? "Stop listening" : "Dictate"}
                  variant={voice.listening ? "secondary" : "ghost"}
                  onClick={() => (voice.listening ? voice.stop() : voice.start())}
                  aria-pressed={voice.listening}
                >
                  {voice.listening ? <Square className="motion-safe:animate-pulse" /> : <Mic />}
                </IconButton>
              )}
              {chat.streaming ? (
                <IconButton key="stop" label="Stop generating" variant="default" onClick={() => void chat.stop()}>
                  <Square />
                </IconButton>
              ) : (
                <IconButton key="send" label="Send" variant="default" type="submit" disabled={!canSend}>
                  <ArrowUp />
                </IconButton>
              )}
            </div>
          </div>
        </div>
      </div>
    </form>
  );
}
