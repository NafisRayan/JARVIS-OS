"use client";

import { useState } from "react";
import { History } from "lucide-react";
import { cn } from "@/lib/cn";
import { ProviderSwitch } from "@/components/chat/ProviderSwitch";
import { refreshProviders } from "@/components/chat/providers-store";
import type { OsChat } from "../hooks/useOsChat";
import { SoundToggle } from "../chrome/SoundToggle";
import { ChatSidebar } from "./ChatSidebar";
import { Composer } from "./Composer";
import { MessageList } from "./MessageList";
import { ModelMenu } from "./ModelMenu";
import { ContextPicker } from "@/components/chat/parity/ChatExtras";
import { GuideButton, SetupWizard, SharedSheet, useSetup } from "@/components/chat/parity/Onboarding";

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
  const [modelError, setModelError] = useState("");
  // Follow the active provider profile: the quick switch updates both.
  const [visionCapable, setVisionCapable] = useState(initialVision);
  // Active profile id (null = legacy); keys ModelMenu so its cached list resets.
  const [providerKey, setProviderKey] = useState<number | null>(null);
  const [setup, reloadSetup] = useSetup();
  const [wizardClosed, setWizardClosed] = useState(false);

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
        <header className="flex items-center gap-2.5 px-5 pt-[max(16px,env(safe-area-inset-top))] pb-1 font-os-mono text-xs tracking-[0.08em] text-os-soft lg:px-11 lg:pt-[26px] lg:pb-2">
          <button
            type="button"
            onClick={() => {
              setDrawerOpen(true);
              onDesktopSidebar(true);
            }}
            aria-label="Show chat history"
            className={cn(
              "flex size-10 shrink-0 items-center justify-center rounded-full bg-os-chrome text-os-bright backdrop-blur-md transition-colors hover:bg-os-chrome-hover lg:size-11",
              desktopSidebar && "lg:hidden",
            )}
          >
            <History className="size-[18px]" />
          </button>
          <span aria-hidden className="size-[7px] shrink-0 rounded-full bg-os-bright" />
          <span className="hidden sm:inline">CHAT —</span>
          <ProviderSwitch
            onSwitched={(p) => {
              setModel(p.model);
              setVisionCapable(p.visionCapable);
              setModelError("");
              setProviderKey(p.id); // new id remounts ModelMenu: its cached list was the old provider's
            }}
            onError={setModelError}
            className="max-w-[9rem] shrink-0 truncate border-b border-dashed border-os-bright/40 bg-transparent pb-px font-os-mono text-xs tracking-[0.08em] text-os-bright uppercase outline-none hover:border-solid focus-visible:border-solid [&_option]:bg-os-panel"
          />
          <ModelMenu
            key={providerKey ?? "legacy"}
            model={model}
            onChange={(m) => {
              setModel(m);
              void refreshProviders(); // Settings shows the profile's new model
            }}
            onError={setModelError}
          />
          <span className="hidden shrink-0 sm:inline">— {chat.mode.toUpperCase()}</span>
          <span className="ml-auto flex shrink-0 items-center gap-1 text-os-soft">
            <ContextPicker className="md:hidden" />
            <GuideButton />
          </span>
          <SoundToggle on={soundOn} onToggle={onToggleSound} className="shrink-0" />
        </header>

        {chat.cleared && (
          <div className="flex justify-center px-5 pt-2 lg:px-11">
            <button
              type="button"
              onClick={chat.restoreCleared}
              role="status"
              className="flex items-center gap-3 rounded-full border border-os-hairline bg-os-panel px-4 py-2 font-os-mono text-[11px] tracking-[0.08em] text-os-soft transition-colors duration-250 ease-os hover:border-os-bright hover:text-os-bright"
            >
              TRANSCRIPT CLEARED <span className="text-os-bright">— UNDO</span>
            </button>
          </div>
        )}

        <MessageList
          messages={chat.messages}
          streaming={chat.streaming}
          storageError={storageError}
          error={chat.error || modelError}
          followups={chat.followups}
          onFollowup={(f) => chat.send(f)}
          onRegenerate={(id) => chat.regenerate(id)}
          onReadAloud={chat.readAloud}
          onSelectVersion={chat.selectVersion}
          onEdit={chat.editMessage}
          onDelete={chat.deleteMessage}
          onApprove={chat.respondApproval}
          onDismissError={chat.clearError}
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
