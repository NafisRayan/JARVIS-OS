"use client";

import type { MouseEvent, RefObject } from "react";
import { ArrowLeft, Camera, Eraser, Globe, RefreshCw, Square } from "lucide-react";
import { IconButton } from "@/components/shared/kit";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import type { SessionSummary } from "./types";

type RunManual = (payload: Record<string, unknown>) => Promise<void>;

/** Address bar and page controls. */
export function BrowserToolbar({
  url,
  setUrl,
  hasSession,
  busy,
  streaming,
  runManual,
}: {
  url: string;
  setUrl: (value: string) => void;
  hasSession: boolean;
  busy: boolean;
  streaming: boolean;
  runManual: RunManual;
}) {
  const disabled = !hasSession || busy || streaming;
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-1 border-b px-3 py-2">
      <IconButton label="Back" disabled={disabled} onClick={() => void runManual({ action: "back" })}>
        <ArrowLeft aria-hidden />
      </IconButton>
      <IconButton label="Reload page" disabled={disabled} onClick={() => void runManual({ action: "reload" })}>
        {busy ? <Spinner /> : <RefreshCw aria-hidden />}
      </IconButton>
      {/* Own row on phones, inline from sm up. */}
      <form
        className="order-last flex min-w-0 basis-full gap-2 sm:order-none sm:flex-1 sm:basis-0"
        onSubmit={(e) => {
          e.preventDefault();
          if (url.trim()) void runManual({ action: "navigate", url: url.trim() });
        }}
      >
        <Input
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          disabled={disabled}
          placeholder="https://example.com"
          aria-label="Browser URL"
          className="flex-1"
        />
        <Button type="submit" variant="outline" disabled={disabled || !url.trim()}>
          Go
        </Button>
      </form>
      <IconButton label="Refresh screenshot" disabled={disabled} onClick={() => void runManual({ action: "screenshot" })}>
        <Camera aria-hidden />
      </IconButton>
      <IconButton label="Stop browser process" disabled={disabled} onClick={() => void runManual({ action: "stop" })}>
        <Square aria-hidden />
      </IconButton>
      <IconButton label="Clear session messages" disabled={disabled} onClick={() => void runManual({ action: "clear" })}>
        <Eraser aria-hidden />
      </IconButton>
    </div>
  );
}

/** Live screenshot; clicks on it are sent to the page. */
export function BrowserViewport({
  selected,
  working,
  needsSetup,
  imgRef,
  onViewportClick,
}: {
  selected: SessionSummary | null;
  working: boolean;
  needsSetup: boolean;
  imgRef: RefObject<HTMLImageElement | null>;
  onViewportClick: (e: MouseEvent<HTMLButtonElement>) => void;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center overflow-auto bg-muted p-3">
      {selected?.lastScreenshot ? (
        // The button is the page image itself, so it takes the image's size.
        <Button
          variant="ghost"
          onClick={onViewportClick}
          aria-label="Interactive browser viewport: click to send pointer event"
          className="relative h-auto max-h-full max-w-full shrink cursor-crosshair overflow-hidden p-0"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            ref={imgRef}
            src={selected.lastScreenshot}
            alt={selected.pageTitle ? `Browser viewport: ${selected.pageTitle}` : "Live browser viewport"}
            className="block max-h-[calc(100dvh-180px)] w-auto object-contain"
          />
          {working && (
            <Badge variant="secondary" className="absolute top-3 right-3">
              <Spinner aria-hidden /> Working…
            </Badge>
          )}
        </Button>
      ) : (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Globe aria-hidden />
            </EmptyMedia>
            <EmptyTitle>No active page yet</EmptyTitle>
            <EmptyDescription>Enter a URL above or send an instruction to launch Chromium.</EmptyDescription>
            {needsSetup && (
              <EmptyDescription>
                Install <code className="font-mono">playwright-core</code> locally for Host mode, or set{" "}
                <code className="font-mono">BROWSER_WS_URL</code> for Cloud mode.
              </EmptyDescription>
            )}
          </EmptyHeader>
        </Empty>
      )}
    </div>
  );
}

/** Keyboard input bar for human takeover. */
export function ManualInputBar({
  text,
  setText,
  disabled,
  runManual,
}: {
  text: string;
  setText: (value: string) => void;
  disabled: boolean;
  runManual: RunManual;
}) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!text) return;
        setText("");
        void runManual({ action: "typeText", text, submit: true });
      }}
      className="flex shrink-0 flex-wrap items-center gap-2 border-t p-3"
    >
      <Label htmlFor="browser-manual-input" className="basis-full sm:basis-auto">
        Manual takeover
      </Label>
      <Input
        id="browser-manual-input"
        value={text}
        onChange={(e) => setText(e.target.value)}
        disabled={disabled}
        placeholder="Click a field in the viewport above, then type here & press Enter…"
        className="flex-1"
      />
      <Button type="submit" variant="outline" disabled={!text || disabled}>
        Send keys
      </Button>
    </form>
  );
}
