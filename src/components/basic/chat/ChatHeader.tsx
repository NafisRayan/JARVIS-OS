"use client";

import Link from "next/link";
import { Menu, Settings, Share2, SquarePen, Volume2, VolumeX } from "lucide-react";
import { ModelPicker } from "@/components/chat/ModelPicker";
import { ProviderSwitch } from "@/components/chat/ProviderSwitch";
import { ContextPicker } from "@/components/chat/parity/ChatExtras";
import { GuideButton } from "@/components/chat/parity/Onboarding";
import type { ActiveProviderInfo } from "@/components/chat/providers-store";
import { IconButton } from "@/components/shared/kit";

type Props = {
  model: string;
  onModelChange: (model: string) => void;
  onSwitched: (active: ActiveProviderInfo) => void;
  onError: (message: string) => void;
  muted: boolean;
  onToggleSound: () => void;
  onOpenSidebar: () => void;
  /** Omitted while there is nothing to share. */
  onShare?: () => void;
  onNewChat: () => void;
};

/** Top bar: menu, model and provider on the left, chat actions on the right.
 * Wraps to a second row when both groups don't fit (phones). */
export function ChatHeader({ model, onModelChange, onSwitched, onError, muted, onToggleSound, onOpenSidebar, onShare, onNewChat }: Props) {
  return (
    <header className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
      <div className="flex max-w-full min-w-0 items-center gap-2">
        <IconButton label="Menu" className="lg:hidden" onClick={onOpenSidebar}>
          <Menu aria-hidden />
        </IconButton>
        <ModelPicker model={model} onChange={onModelChange} settingsHref="/basic/settings" className="max-w-56" />
        <ProviderSwitch onSwitched={onSwitched} onError={onError} className="max-w-36 min-w-0" />
      </div>
      <div className="ml-auto flex max-w-full min-w-0 flex-wrap items-center justify-end gap-1">
        <ContextPicker />
        <IconButton
          label={muted ? "Sound off — replies are text-only" : "Sound on — replies are spoken aloud"}
          aria-pressed={!muted}
          size="icon-sm"
          onClick={onToggleSound}
        >
          {muted ? <VolumeX aria-hidden /> : <Volume2 aria-hidden />}
        </IconButton>
        {onShare && (
          <IconButton label="Share conversation" size="icon-sm" onClick={onShare}>
            <Share2 aria-hidden />
          </IconButton>
        )}
        <GuideButton />
        <IconButton label="New chat" size="icon-sm" onClick={onNewChat}>
          <SquarePen aria-hidden />
        </IconButton>
        <IconButton label="Settings & help" size="icon-sm" asChild>
          <Link href="/basic/settings">
            <Settings aria-hidden />
          </Link>
        </IconButton>
      </div>
    </header>
  );
}
