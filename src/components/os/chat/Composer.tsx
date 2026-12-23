"use client";

import { useRef, useState } from "react";
import { ArrowUp, Mic, Paperclip, Square, X } from "lucide-react";
import type { AgentMode } from "@/lib/jarvis-agent";
import { cn } from "@/lib/cn";
import type { OsChat } from "../hooks/useOsChat";
import { useSlidingIndicator } from "../hooks/useSlidingIndicator";
import { AttachmentChips, ContextPicker, GenerationParamsButton, QueueChips, type Attachment } from "@/components/chat/parity/ChatExtras";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

const MODES: ReadonlyArray<{ value: AgentMode; label: string; short: string }> = [
  { value: "chat", label: "CHAT", short: "CHAT" },
  { value: "research", label: "DEEP RESEARCH", short: "RESEARCH" },
];

const ALL_UPLOAD_ACCEPT =
  "image/*,.pdf,.txt,.md,.json,.csv,.tsv,.xml,.yaml,.yml,.log,.html,.css,.js,.jsx,.ts,.tsx,.py,.go,.rs,.java,.kt,.c,.cpp,.h,.cs,.php,.sh,.sql,.swift,.rb";

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

async function uploadAttachment(file: File): Promise<Attachment> {
  const form = new FormData();
  form.append("file", file);
  const res = await fetch("/api/attachments", { method: "POST", body: form });
  const data = (await res.json()) as Attachment & { error?: string };
  if (!res.ok) throw new Error(data.error || "Attach failed");
  return data;
}

type Props = {
  chat: OsChat;
  /** Extra bottom room when the floating pill nav sits over the composer. */
  clearNav: boolean;
  /** Image attach is only offered when the model can actually see images. */
  visionCapable: boolean;
};

/** Directive input, mode switch, image attach, mic, send/stop. */
export function Composer({ chat, clearNav, visionCapable }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploadErr, setUploadErr] = useState("");
  const { containerRef, indicatorRef } = useSlidingIndicator<HTMLDivElement, HTMLSpanElement>(chat.mode);
  const { voice } = chat;
  // While a reply streams, typed messages queue (sent in order afterwards).
  const canSend = chat.input.trim().length > 0 || ((chat.image !== null || chat.attachments.length > 0) && !chat.streaming);
  const submit = () => {
    if (canSend) chat.send(chat.input, chat.image);
  };
  const pill = "flex items-center gap-1.5 rounded-full border border-os-hairline font-os-mono text-[11px] tracking-[0.08em] text-os-soft transition-colors duration-250 hover:border-os-bright hover:text-os-bright";

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className={cn(
        "flex flex-col gap-3.5 border-t border-os-hairline bg-os-bg px-5 pt-4 lg:px-11 lg:pt-[26px]",
        // phones: always clear the bottom-center nav; lg: only when not docked in the sidebar
        "pb-[calc(96px+env(safe-area-inset-bottom))] sm:pb-[calc(116px+env(safe-area-inset-bottom))]",
        clearNav ? "lg:pb-[120px]" : "lg:pb-14",
      )}
    >
      <QueueChips queue={chat.queue.queue} onClear={chat.queue.clear} />
      <AttachmentChips items={chat.attachments} onRemove={(i) => chat.setAttachments(chat.attachments.filter((_, k) => k !== i))} />
      {chat.image && (
        <span className="relative inline-block self-start">
          {/* Local data URL preview — nothing for next/image to optimize. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={chat.image} alt="Attached image" className="size-24 rounded-[10px] border border-os-hairline object-cover" />
          <Button
            variant="bare"
            size="none"
            onClick={() => chat.setImage(null)}
            aria-label="Remove image"
            className="absolute -top-2 -right-2 flex size-[22px] items-center justify-center rounded-full bg-os-bright text-os-ink"
          >
            <X className="size-3" />
          </Button>
        </span>
      )}

      <Textarea

        variant="bare"
        rows={2}
        value={voice.listening ? voice.interim : chat.input}
        onChange={(e) => chat.setInput(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            submit();
          }
        }}
        placeholder={voice.listening ? "LISTENING…" : "Type a directive"}
        aria-label="Message"
        className="max-h-[180px] w-full resize-none bg-transparent text-xl leading-[1.2] font-medium tracking-[-0.02em] text-os-bright caret-white outline-none placeholder:text-os-grey sm:text-[clamp(22px,2.2vw,34px)]"
      />

      <div className="flex items-center gap-2 sm:gap-[18px]">
        <div ref={containerRef} role="radiogroup" aria-label="Mode" className="relative flex items-center rounded-full bg-os-pill p-1">
          <span
            ref={indicatorRef}
            aria-hidden
            className="absolute top-1 bottom-1 rounded-full bg-os-bright transition-[left,width] duration-350 ease-os"
          />
          {MODES.map((m) => {
            const active = chat.mode === m.value;
            return (
              <Button
                variant="bare"
                size="none"
                key={m.value}
                role="radio"
                aria-checked={active}
                data-active={active}
                onClick={() => chat.setMode(m.value)}
                className={cn(
                  "relative z-10 rounded-full px-3 py-[9px] font-os-mono text-[10px] tracking-widest whitespace-nowrap transition-colors duration-300 sm:px-4 sm:py-[7px]",
                  active ? "text-os-ink" : "text-os-bright",
                )}
              >
                <span className="sm:hidden">{m.short}</span>
                <span className="hidden sm:inline">{m.label}</span>
              </Button>
            );
          })}
        </div>

        <Button

          variant="bare"

          size="none"
          onClick={() => fileRef.current?.click()}
          data-tip="Upload image or file"
          aria-label="Upload image or file"
          className={cn(pill, "p-2.5 sm:px-[18px] sm:py-[9px]")}
        >
          <Paperclip aria-hidden className="size-3.5" />
          <span className="sr-only sm:not-sr-only">UPLOAD</span>
        </Button>
        <Input
          variant="bare"
          ref={fileRef}
          type="file"
          multiple
          accept={ALL_UPLOAD_ACCEPT}
          hidden
          onChange={async (e) => {
            const files = Array.from(e.target.files ?? []);
            // Reset only after reads finish: resetting first invalidates
            // the File handle in some Chromium builds (see DocumentsSection).
            if (!files.length) {
              e.target.value = "";
              return;
            }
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
                  if (visionCapable) {
                    const dataUrl = await readAsDataUrl(f);
                    chat.setImage(dataUrl);
                  } else {
                    setUploadErr("Active model doesn't support images");
                  }
                } else {
                  nextAttachments.push(await uploadAttachment(f));
                }
              }
              if (nextAttachments.length) {
                chat.setAttachments([...chat.attachments, ...nextAttachments]);
              }
            } catch (err) {
              setUploadErr(err instanceof Error ? err.message : "Upload failed");
            } finally {
              e.target.value = "";
            }
          }}
        />
        {uploadErr && (
          <span role="alert" className="font-os-mono text-[11px] text-red-400">
            {uploadErr}
          </span>
        )}
        <ContextPicker className="hidden text-os-soft md:inline-flex" />

        <span className="flex-1" />

        <span className="text-os-soft">
          <GenerationParamsButton />
        </span>

        {voice.supported && (
          <Button
            variant="bare"
            size="none"
            onClick={() => (voice.listening ? voice.stop() : voice.start())}
            aria-pressed={voice.listening}
            className={cn(pill, "p-2.5 sm:px-[18px] sm:py-[9px]", voice.listening && "text-os-bright motion-safe:animate-os-eq")}
          >
            {voice.listening ? <Square aria-hidden className="size-3" /> : <Mic aria-hidden className="size-3.5" />}
            <span className="sr-only sm:not-sr-only">{voice.listening ? "LISTENING" : "MIC"}</span>
          </Button>
        )}

        {chat.streaming ? (
          <Button
            variant="bare"
            size="none"
            onClick={() => void chat.stop()}
            aria-label="Stop generating"
            className="flex size-12 shrink-0 items-center justify-center rounded-full bg-os-bright text-os-ink transition-transform duration-250 ease-os hover:scale-105 sm:size-[54px]"
          >
            <Square className="size-3.5" />
          </Button>
        ) : (
          <Button
            variant="bare"
            size="none"
            type="submit"
            disabled={!canSend}
            aria-label="Send"
            className="flex size-12 shrink-0 items-center justify-center rounded-full bg-os-bright text-os-ink transition-transform duration-250 ease-os enabled:hover:scale-105 disabled:pointer-events-auto disabled:cursor-default disabled:opacity-35 sm:size-[54px]"
          >
            <ArrowUp className="size-[18px]" />
          </Button>
        )}
      </div>
    </form>
  );
}
