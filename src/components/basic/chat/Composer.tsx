"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useEffect, useRef, useState } from "react";
import type { AgentMode } from "@/lib/jarvis-agent";
import { MODES } from "./config";
import { Icon } from "./icons";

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

/** Attachment preview thumbnail with an × remove button, pinned above the
 * composer input (matches the elle-style chat design). */
function ImageAttached({ imageB64, onRemove }: { imageB64: string; onRemove: () => void }) {
  return (
    <div className="mb-2 flex">
      <div className="relative">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={imageB64} alt="Attached image" className="h-16 w-16 rounded-2xl border border-border object-cover" />
        <Button variant="bare" size="none"
          onClick={onRemove}
          data-tip="Remove image"
          aria-label="Remove image"
          className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-foreground text-background shadow-md transition-transform hover:scale-110"
        >
          <Icon.Close className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );
}

function ModePicker({ mode, setMode }: { mode: AgentMode; setMode: (m: AgentMode) => void }) {
  return (
    <div className="mb-2 flex items-center justify-center">
      <div role="group" aria-label="Agent mode" className="flex items-center gap-1 rounded-full bg-surface p-1">
        {MODES.map((m) => (
          <Button variant="bare" size="none"
            key={m.value}
            onClick={() => setMode(m.value)}
            aria-pressed={mode === m.value}
            data-tip={m.title}
            aria-label={m.title}
            className={`flex h-8 items-center rounded-full px-3.5 text-[13px] font-medium transition-colors ${
              mode === m.value
                ? "grad-brand-deep text-on-brand"
                : "text-muted hover:bg-surface-hover hover:text-foreground"
            }`}
          >
            {m.label}
          </Button>
        ))}
      </div>
    </div>
  );
}

/** The floating composer: attach popover, textarea, mic, send/stop. Owns the
 * attach-menu open state and the (hidden) file input. */
export function Composer({ input, setInput, onSend, streaming, onStop, imageB64, setImageB64, visionCapable, listening, voiceMode, onStartVoice, onEndVoice, mode, setMode, openCamera, composerRef, topSlot, toolsSlot, canQueue, hasAttachments }: Props) {
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const attachRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Attach popover: outside-click and Escape dismiss it.
  useEffect(() => {
    if (!attachMenuOpen) return;
    const onDown = (e: PointerEvent) => {
      if (!attachRef.current?.contains(e.target as Node)) setAttachMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAttachMenuOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [attachMenuOpen]);

  async function onPickImage(file: File) {
    const { promise, resolve, reject } = Promise.withResolvers<string>();
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(file);
    setImageB64(await promise);
  }

  const canSend = canQueue
    ? input.trim().length > 0 || ((imageB64 || hasAttachments) && !streaming)
    : (input.trim().length > 0 || imageB64 || hasAttachments) && !streaming;

  return (
    <>
      {topSlot}
      {imageB64 && <ImageAttached imageB64={imageB64} onRemove={() => setImageB64(null)} />}
      <ModePicker mode={mode} setMode={setMode} />
      <div className="flex items-center gap-2 rounded-[28px] bg-surface px-2 py-2">
        {visionCapable ? (
          <div ref={attachRef} className="relative">
            <Button variant="bare" size="none"
              onClick={() => setAttachMenuOpen((o) => !o)}
              data-tip="Add photos"
              aria-label="Add photos"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-foreground hover:bg-surface-hover"
            >
              <Icon.Plus className="h-6 w-6" />
            </Button>
            {attachMenuOpen && (
              <div className="menu-elevated absolute bottom-full left-0 z-30 mb-2 w-56 rounded-2xl border border-border bg-surface p-2">
                <Button variant="bare" size="none"
                  onClick={() => {
                    setAttachMenuOpen(false);
                    fileInputRef.current?.click();
                  }}
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm text-foreground hover:bg-surface-hover"
                >
                  <Icon.Upload className="h-5 w-5 text-muted" />
                  Upload photo
                </Button>
                <Button variant="bare" size="none"
                  onClick={() => {
                    setAttachMenuOpen(false);
                    openCamera();
                  }}
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm text-foreground hover:bg-surface-hover"
                >
                  <Icon.Camera className="h-5 w-5 text-muted" />
                  Take a photo
                </Button>
              </div>
            )}
            <Input variant="bare"
              ref={fileInputRef}
              type="file"
              aria-label="Add photos"
              accept="image/*"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                // Reset only after the read finishes: resetting first invalidates
                // the File handle in some Chromium builds (see DocumentsSection).
                if (f) void onPickImage(f).finally(() => { e.target.value = ""; });
                else e.target.value = "";
              }}
            />
          </div>
        ) : (
          <span className="w-2" />
        )}
        {toolsSlot}
        <Textarea variant="bare"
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
          placeholder={listening ? "Listening…" : "Ask JARVIS anything"}
          className="max-h-40 min-w-0 flex-1 resize-none bg-transparent py-1.5 text-base font-normal leading-6 outline-none caret-accent placeholder:text-muted"
        />
        <Button variant="bare" size="none"
          onClick={() => (voiceMode ? onEndVoice() : onStartVoice())}
          data-tip="Voice conversation"
          aria-label="Voice conversation"
          className={`grad-brand-deep flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-on-brand ${
            listening ? "motion-safe:animate-pulse" : "opacity-90 hover:opacity-100"
          }`}
        >
          <Icon.Mic className="h-5 w-5" />
        </Button>
        {streaming ? (
          <Button variant="bare" size="none"
            onClick={onStop}
            data-tip="Stop"
            aria-label="Stop"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent-deep text-on-brand hover:opacity-90"
          >
            <Icon.Square className="h-5 w-5" />
          </Button>
        ) : (
          <Button variant="bare" size="none"
            onClick={() => onSend(input, imageB64)}
            disabled={!canSend}
            data-tip="Send"
            aria-label="Send"
            className={`grad-brand-deep flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-on-brand transition-opacity ${
              canSend ? "hover:opacity-90" : "opacity-40"
            }`}
          >
            <Icon.ArrowUp className="h-5 w-5" />
          </Button>
        )}
      </div>
    </>
  );
}
