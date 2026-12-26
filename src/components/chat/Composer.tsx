"use client";

import { useState } from "react";
import { ArrowUp, Mic, Square, X } from "lucide-react";
import type { AgentMode } from "@/lib/jarvis-agent";
import { cn } from "@/lib/cn";
import { shrinkImage } from "@/lib/image-shrink";
import {
  AttachmentChips,
  ContextPicker,
  AttachButton,
  GenerationParamsButton,
  QueueChips,
  uploadAttachment,
  type Attachment,
} from "@/components/chat/parity/ChatExtras";
import { IconButton, SegmentedTabs } from "@/components/shared/kit";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import type { VoicePhase } from "@/hooks/useVoiceInput";
import { useDraft } from "./draft";
import type { JarvisChat } from "./useJarvisChat";

const MODES: ReadonlyArray<{ id: AgentMode; label: string }> = [
  { id: "chat", label: "Chat" },
  { id: "research", label: "Research" },
];

/** What the mic is doing. On-device models take a while to load and run. */
const VOICE_STATUS: Partial<Record<VoicePhase, string>> = {
  listening: "Listening…",
  loading: "Loading the speech model…",
  transcribing: "Transcribing…",
};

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
  const input = useDraft(chat.draft);
  const { voice } = chat;
  const voiceBusy = voice.phase === "loading" || voice.phase === "transcribing";
  // While a reply streams, typed messages queue (sent in order afterwards).
  const canSend = input.trim().length > 0 || ((chat.image !== null || chat.attachments.length > 0) && !chat.streaming);
  const submit = () => {
    if (canSend) chat.send(input, chat.image);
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
          if (visionCapable) chat.setImage(await shrinkImage(f));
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
            <img src={chat.image} alt="Attached image" className="size-24 rounded-lg object-cover" />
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

        <div
          data-surface="raised"
          className="flex flex-col gap-1 rounded-xl border border-transparent bg-card p-2.5 transition-[border-color,box-shadow] focus-within:border-ring focus-within:shadow-focus"
        >
          {/* The surrounding box is the field: the textarea itself is borderless. */}
          <Textarea
            rows={2}
            value={voice.listening ? voice.interim : input}
            onChange={(e) => chat.setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                submit();
              }
            }}
            placeholder={VOICE_STATUS[voice.phase] ?? "Type a message"}
            aria-label="Message"
            className="max-h-[180px] min-h-12 resize-none border-0 bg-transparent px-2.5 py-1.5 focus-visible:shadow-none"
          />

          <div className="flex items-center gap-1 max-md:[&_button:not([data-slot=tabs-trigger])]:size-8">
            {/* Phones shrink the toggle (smaller text/padding) so the single
             * row still fits next to the action icons. */}
            <SegmentedTabs
              items={MODES}
              active={chat.mode}
              onSelect={chat.setMode}
              aria-label="Mode"
              className="max-md:[&_[data-slot=tabs-list]]:gap-1 max-md:[&_[data-slot=tabs-list]]:p-1 max-md:[&_[data-slot=tabs-trigger]]:h-9 max-md:[&_[data-slot=tabs-trigger]]:gap-1 max-md:[&_[data-slot=tabs-trigger]]:px-2.5 max-md:[&_[data-slot=tabs-trigger]]:text-xs max-[359px]:[&_[data-slot=tabs-list]]:gap-0.5! max-[359px]:[&_[data-slot=tabs-list]]:p-0.5! max-[359px]:[&_[data-slot=tabs-trigger]]:gap-1! max-[359px]:[&_[data-slot=tabs-trigger]]:h-8! max-[359px]:[&_[data-slot=tabs-trigger]]:px-2! max-[359px]:[&_[data-slot=tabs-trigger]]:text-[11px]!"
            />
            <AttachButton photo={visionCapable} onFiles={attach} />
            <ContextPicker className="hidden md:inline-flex" />
            <div className="ml-auto flex shrink-0 items-center gap-1">
              <GenerationParamsButton />
              {/* Announced too: the placeholder is not read out when it changes. */}
              <span role="status" className="sr-only">
                {VOICE_STATUS[voice.phase]}
              </span>
              {voice.supported && (
                <IconButton
                  label={VOICE_STATUS[voice.phase] && !voice.listening ? VOICE_STATUS[voice.phase]! : voice.listening ? "Stop listening" : "Dictate"}
                  disabled={voiceBusy}
                  variant={voice.listening ? "default" : "secondary"}
                  onClick={() => (voice.listening ? voice.stop() : voice.start())}
                  aria-pressed={voice.listening}
                >
                  {voiceBusy ? <Spinner /> : voice.listening ? <Square className="motion-safe:animate-pulse" /> : <Mic />}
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
