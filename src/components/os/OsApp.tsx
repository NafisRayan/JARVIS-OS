"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import type { ChatBootstrap } from "@/lib/bootstrap";
import { readSoundPref, writeSoundPref } from "@/lib/sound-pref";
import { cn } from "@/lib/cn";
import { ChatView } from "./chat/ChatView";
import { DataView } from "./data/DataView";
import { PillNav } from "./chrome/PillNav";
import { TopChrome } from "./chrome/TopChrome";
import { ViewToggles } from "./chrome/ViewToggles";
import { ToolGrid } from "./grid/ToolGrid";
import { useOsChat } from "./hooks/useOsChat";
import { useOsView, type OsView } from "./hooks/useOsView";
import { SettingsView } from "./settings/SettingsView";
import { toolSeed, type Tool } from "./tools/catalog";
import { ToolsOverlay } from "./tools/ToolsOverlay";

/** One full-screen view. All three stay mounted so chat state and the WebGL
 * grid survive view switches; inactive views fade out and become inert. */
function ViewPane({ id, active, children }: { id: OsView; active: boolean; children: ReactNode }) {
  return (
    <section
      id={`view-${id}`}
      aria-label={id}
      aria-hidden={!active}
      inert={!active}
      className={cn(
        "fixed inset-0 transition-[opacity,translate] duration-450 ease-os will-change-[opacity,translate]",
        active
          ? "visible translate-none opacity-100"
          : cn(
              // `invisible` (visibility:hidden) drops inactive views — and their
              // headings — from the accessibility tree, unlike opacity alone (QA-14).
              "invisible pointer-events-none opacity-0",
              id === "settings" || id === "data" ? "translate-x-[30px] -translate-y-6" : "translate-x-10 -translate-y-[30px]",
            ),
      )}
    >
      {children}
    </section>
  );
}

/** /os — Tools (WebGL grid + list), Chat, Data and Settings in one shell. */
export function OsApp({ bootstrap }: { bootstrap: ChatBootstrap }) {
  const [view, setView] = useOsView();
  const [soundOn, setSoundOn] = useState(true);
  // Sound is a product-wide preference shared with /basic via sound-pref.
  // Restore the last choice; child hook effects have already run by the time
  // this does, so the read is safe.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- persisted UI state, browser-only
    setSoundOn(readSoundPref());
  }, []);
  const [toolsListOpen, setToolsListOpen] = useState(false);
  const [desktopSidebar, setDesktopSidebar] = useState(true);
  const chat = useOsChat(bootstrap, soundOn);

  // The list overlay belongs to the Tools view: any navigation closes it.
  const listOpen = toolsListOpen && view === "tools";
  useEffect(() => {
    const close = () => setToolsListOpen(false);
    addEventListener("hashchange", close);
    return () => removeEventListener("hashchange", close);
  }, []);

  const { setInput, voice } = chat;
  const openToolInChat = useCallback(
    (seed: string) => {
      setInput(seed);
      setToolsListOpen(false);
      setView("chat");
    },
    [setInput, setView],
  );
  const pickTile = useCallback((title: string) => openToolInChat(toolSeed(title)), [openToolInChat]);
  const pickRow = useCallback((t: Tool) => openToolInChat(t.seed), [openToolInChat]);
  const closeList = useCallback(() => setToolsListOpen(false), []);
  const toggleSound = useCallback(() => {
    setSoundOn((on) => {
      const next = !on;
      writeSoundPref(next);
      return next;
    });
  }, []);
  const talk = useCallback(() => {
    // "Let's Talk": open chat listening; replies are spoken when SOUND is on.
    setView("chat");
    voice.start();
  }, [setView, voice]);

  return (
    <div className="fixed inset-0 overflow-hidden bg-os-bg font-os-sans text-os-bright antialiased">
      <TopChrome visible={view === "tools" && !listOpen} soundOn={soundOn} onToggleSound={toggleSound} onTalk={talk} />

      <main>
        <ViewPane id="tools" active={view === "tools"}>
          <h1 className="sr-only">JARVIS tools</h1>
          <ToolGrid active={view === "tools" && !listOpen} onPick={pickTile} />
        </ViewPane>
        <ViewPane id="chat" active={view === "chat"}>
          <h1 className="sr-only">Chat with JARVIS</h1>
          <ChatView
            chat={chat}
            initialModel={bootstrap.model}
            storageError={bootstrap.storageError}
            visionCapable={bootstrap.visionCapable}
            soundOn={soundOn}
            onToggleSound={toggleSound}
            desktopSidebar={desktopSidebar}
            onDesktopSidebar={setDesktopSidebar}
          />
        </ViewPane>
        <ViewPane id="data" active={view === "data"}>
          <DataView active={view === "data"} />
        </ViewPane>
        <ViewPane id="settings" active={view === "settings"}>
          <SettingsView active={view === "settings"} />
        </ViewPane>
      </main>

      <ToolsOverlay open={listOpen} onClose={closeList} onPick={pickRow} />

      <ViewToggles
        visible={view === "tools"}
        listOpen={listOpen}
        onShowGrid={closeList}
        onShowList={() => setToolsListOpen(true)}
      />
      <PillNav view={view} hidden={listOpen} dockedLeft={desktopSidebar} />
    </div>
  );
}
