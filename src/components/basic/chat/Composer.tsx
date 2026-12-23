"use client";

import { useRef } from "react";
import { ArrowUp, Camera, ImagePlus, Mic, Plus, Square, X } from "lucide-react";
import { Hint, IconButton, SegmentedTabs } from "@/components/shared/kit";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { AgentMode } from "@/lib/jarvis-agent";
import { MODES } from "./config";

type Props = {
  input: string;
  setInput: (v: string) => void;
  onSend: (text: string, image?: string | null) => void;
  streaming: boolean;
  onStop: () => void;
  imageB64: string | null;
  setImageB64: (v: string | null) => void;
  visionCapable: boolean;
  listening: boolean;
  voiceMode: boolean;
  onStartVoice: () => void;
  onEndVoice: () => void;
  mode: AgentMode;
  setMode: (m: AgentMode) => void;
  openCamera: () => void;
  /** Forwarded so tool cards can focus the textarea (prefill flow). */
  composerRef: React.RefObject<HTMLTextAreaElement | null>;
  /** Parity extras: queued messages + file chips above the input. */
  topSlot?: React.ReactNode;
  /** Parity extras: attach-file / params / context controls in the bar. */
  toolsSlot?: React.ReactNode;
  /** Composer allows sending while a reply streams (it queues). */
  canQueue?: boolean;
  hasAttachments?: boolean;
};

const MODE_TABS = MODES.map((m) => ({ id: m.value, label: m.label }));

function ModePicker({ mode, setMode }: { mode: AgentMode; setMode: (m: AgentMode) => void }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <SegmentedTabs aria-label="Agent mode" items={MODE_TABS} active={mode} onSelect={setMode} />
      <Hint className="hidden truncate sm:block">{MODES.find((m) => m.value === mode)?.title}</Hint>
    </div>
  );
}

/** Photo menu: upload a file or open the camera. Owns the hidden file input. */
function PhotoMenu({ onImage, openCamera }: { onImage: (dataUrl: string) => void; openCamera: () => void }) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  async function onPickImage(file: File) {
    const { promise, resolve, reject } = Promise.withResolvers<string>();
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(file);
    onImage(await promise);
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label="Add photos">
            <Plus aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent side="top" align="start">
          <DropdownMenuItem onSelect={() => fileInputRef.current?.click()}>
            <ImagePlus aria-hidden /> Upload photo
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={openCamera}>
            <Camera aria-hidden /> Take a photo
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Input
        ref={fileInputRef}
        type="file"
        aria-label="Add photos"
        accept="image/*"
        hidden
        onChange={(e) => {
          const el = e.target;
          const f = el.files?.[0];
          // Reset only after the read finishes: resetting first invalidates
          // the File handle in some Chromium builds (see DocumentsSection).
          if (f) void onPickImage(f).finally(() => { el.value = ""; });
          else el.value = "";
        }}
      />
    </>
  );
}

/** Message composer: mode tabs, attachments, then a bordered box holding the
 * textarea and its toolbar (photos, tools, voice, send/stop). */
export function Composer({ input, setInput, onSend, streaming, onStop, imageB64, setImageB64, visionCapable, listening, voiceMode, onStartVoice, onEndVoice, mode, setMode, openCamera, composerRef, topSlot, toolsSlot, canQueue, hasAttachments }: Props) {
  const canSend = canQueue
    ? input.trim().length > 0 || ((imageB64 || hasAttachments) && !streaming)
    : (input.trim().length > 0 || imageB64 || hasAttachments) && !streaming;

  return (
    <div className="flex min-w-0 flex-col gap-2">
      {topSlot}
      {imageB64 && (
        <div className="flex items-start gap-1">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={imageB64} alt="Attached image" className="size-16 rounded-md border object-cover" />
          <IconButton label="Remove image" size="icon-sm" onClick={() => setImageB64(null)}>
            <X aria-hidden />
          </IconButton>
        </div>
      )}
      <ModePicker mode={mode} setMode={setMode} />
      <div className="rounded-lg border border-input bg-background shadow-xs transition-[color,box-shadow] focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50 dark:bg-input/30">
        {/* The box above carries the border and focus ring, so the textarea drops its own. */}
        <Textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              onSend(input, imageB64);
            }
          }}
          ref={composerRef}
          rows={1}
          aria-label="Message"
          placeholder={listening ? "Listening…" : "Ask JARVIS anything"}
          className="max-h-40 min-h-0 resize-none border-0 bg-transparent shadow-none focus-visible:ring-0 dark:bg-transparent"
        />
        <div className="flex items-center gap-1 p-2">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
            {visionCapable && <PhotoMenu onImage={setImageB64} openCamera={openCamera} />}
            {toolsSlot}
          </div>
          <IconButton
            label="Voice conversation"
            variant={listening ? "secondary" : "ghost"}
            className={listening ? "motion-safe:animate-pulse" : undefined}
            onClick={() => (voiceMode ? onEndVoice() : onStartVoice())}
          >
            <Mic aria-hidden />
          </IconButton>
          {streaming ? (
            <IconButton label="Stop" variant="default" onClick={onStop}>
              <Square aria-hidden />
            </IconButton>
          ) : (
            <IconButton label="Send" variant="default" onClick={() => onSend(input, imageB64)} disabled={!canSend}>
              <ArrowUp aria-hidden />
            </IconButton>
          )}
        </div>
      </div>
    </div>
  );
}
