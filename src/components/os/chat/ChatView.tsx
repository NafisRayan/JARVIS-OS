"use client";

import { useEffect, useState } from "react";
import { PanelLeft, Volume2, VolumeX } from "lucide-react";
import { cn } from "@/lib/cn";
import { ModelPicker } from "@/components/chat/ModelPicker";
import { ContextPicker } from "@/components/chat/parity/ChatExtras";
import { GuideButton, SetupWizard, SharedSheet, useSetup } from "@/components/chat/parity/Onboarding";
import { ProviderSwitch } from "@/components/chat/ProviderSwitch";
import { refreshProviders } from "@/components/chat/providers-store";
import { IconButton } from "@/components/shared/kit";
import type { OsChat } from "../hooks/useOsChat";
import { ChatSidebar } from "./ChatSidebar";
import { Composer } from "./Composer";
import { MessageList } from "./MessageList";

/** Tailwind's lg: from here the sidebar is docked instead of a Sheet. */
const DOCKED = "(min-width: 64rem)";

type Props = {
  chat: OsChat;
  initialModel: string;
  storageError: boolean;
  visionCapable: boolean;
  soundOn: boolean;
  onToggleSound: () => void;
  desktopSidebar: boolean;
  onDesktopSidebar: (open: boolean) => void;
};

export function ChatView({ chat, initialModel, storageError, visionCapable: initialVision, soundOn, onToggleSound, desktopSidebar, onDesktopSidebar }: Props) {
  const [model, setModel] = useState(initialModel);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [providerError, setProviderError] = useState("");
  // Follow the active provider profile: the quick switch updates both.
  const [visionCapable, setVisionCapable] = useState(initialVision);
  const [setup, reloadSetup] = useSetup();
  const [wizardClosed, setWizardClosed] = useState(false);

  // The Sheet is portalled out of this view, so close it when the view is
  // left (hash navigation) or the window grows to the docked layout.
  useEffect(() => {
    const close = () => setDrawerOpen(false);
    const docked = window.matchMedia(DOCKED);
    docked.addEventListener("change", close);
    window.addEventListener("hashchange", close);
    return () => {
      docked.removeEventListener("change", close);
      window.removeEventListener("hashchange", close);
    };
  }, []);

  return (
    <div className="flex h-full min-h-0">
      <ChatSidebar
        sessions={chat.sessions}
        activeSessionId={chat.activeSessionId}
        desktopOpen={desktopSidebar}
        drawerOpen={drawerOpen}
        onCloseDesktop={() => onDesktopSidebar(false)}
        onCloseDrawer={() => setDrawerOpen(false)}
        onNew={chat.newSession}
        onOpen={chat.openSession}
        onDeleted={chat.removeSession}
      />

      <div className="relative flex h-full min-w-0 flex-1 flex-col">
        <header className="flex flex-col gap-2 border-b px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 lg:px-6">
          <div className="flex items-center gap-2">
            <IconButton
              label="Show chat history"
              onClick={() => {
                if (window.matchMedia(DOCKED).matches) onDesktopSidebar(true);
                else setDrawerOpen(true);
              }}
              className={cn(desktopSidebar && "lg:hidden")}
            >
              <PanelLeft />
            </IconButton>
            <ProviderSwitch
              onSwitched={(p) => {
                setModel(p.model);
                setVisionCapable(p.visionCapable);
                setProviderError("");
              }}
              onError={setProviderError}
              className="max-w-28 sm:max-w-40"
            />
            <ModelPicker model={model} onChange={setModel} settingsHref="#/settings" className="max-w-80" />
            <div className="ml-auto flex shrink-0 items-center gap-1">
              <GuideButton />
              <IconButton label={soundOn ? "Sound on: replies are spoken" : "Sound off: replies are text only"} aria-pressed={soundOn} onClick={onToggleSound}>
                {soundOn ? <Volume2 /> : <VolumeX />}
              </IconButton>
            </div>
          </div>
          <ContextPicker className="md:hidden" />
        </header>

        <MessageList
          messages={chat.messages}
          streaming={chat.streaming}
          storageError={storageError}
          error={chat.error || providerError}
          followups={chat.followups}
          onFollowup={(f) => chat.send(f)}
          onRegenerate={(id) => chat.regenerate(id)}
          onReadAloud={chat.readAloud}
          onSelectVersion={chat.selectVersion}
          onEdit={chat.editMessage}
          onDelete={chat.deleteMessage}
          onApprove={chat.respondApproval}
          onDismissError={() => {
            setProviderError("");
            chat.clearError();
          }}
        />

        <Composer chat={chat} clearNav={!desktopSidebar} visionCapable={visionCapable} />
        <SharedSheet onAsk={(t) => chat.send(t)} onImprove={(t) => chat.send(`Improve this text and reply with only the improved version:\n\n${t}`)} />
        {setup?.showWizard && !wizardClosed && (
          <SetupWizard
            setup={setup}
            onClose={() => {
              setWizardClosed(true);
              void reloadSetup();
              void refreshProviders();
            }}
          />
        )}
      </div>
    </div>
  );
}
