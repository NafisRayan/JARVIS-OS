"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import type { ChatBootstrap } from "@/lib/bootstrap";
import { readSoundPref, writeSoundPref } from "@/lib/sound-pref";
import { cn } from "@/lib/cn";
import { ConfirmProvider } from "@/components/chat/parity/ui";
import { ChatView } from "./chat/ChatView";
import { PillNav } from "./chrome/PillNav";
import { TopChrome } from "./chrome/TopChrome";
import { ViewToggles } from "./chrome/ViewToggles";
import { ToolGrid } from "./grid/ToolGrid";
import { useOsChat } from "./hooks/useOsChat";
import { useOsView, type OsView } from "./hooks/useOsView";
import { toolSeed, type Tool } from "./tools/catalog";
const CodingStudio = dynamic(() => import("@/components/code/CodingStudio"), { ssr: false });
const BrowserStudio = dynamic(() => import("@/components/browser/BrowserStudio"), { ssr: false });
const DataView = dynamic(() => import("./data/DataView").then((m) => m.DataView), { ssr: false });
const SettingsView = dynamic(() => import("./settings/SettingsView").then((m) => m.SettingsView), { ssr: false });
const ToolsOverlay = dynamic(() => import("./tools/ToolsOverlay").then((m) => m.ToolsOverlay), { ssr: false });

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
              id === "settings" || id === "data" || id === "code" || id === "browser" ? "translate-x-[30px] -translate-y-6" : "translate-x-10 -translate-y-[30px]",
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
  const [visited, setVisited] = useState<{ code: boolean; browser: boolean; data: boolean; settings: boolean }>({
    code: view === "code",
    browser: view === "browser",
    data: view === "data",
    settings: view === "settings",
  });
  useEffect(() => {
    if (view === "code" || view === "browser" || view === "data" || view === "settings") {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- track lazy-mounted panes
      setVisited((prev) => (prev[view] ? prev : { ...prev, [view]: true }));
    }
  }, [view]);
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
    <ConfirmProvider
      panelClassName="border border-os-hairline bg-os-panel text-os-bright shadow-2xl shadow-black/60"
      confirmClassName="bg-red-600 hover:bg-red-500"
    >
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
        <ViewPane id="code" active={view === "code"}>
          {visited.code ? <CodingStudio theme="os" active={view === "code"} /> : null}
        </ViewPane>
        <ViewPane id="browser" active={view === "browser"}>
          {visited.browser ? <BrowserStudio theme="os" active={view === "browser"} /> : null}
        </ViewPane>
        <ViewPane id="data" active={view === "data"}>
          {visited.data ? <DataView active={view === "data"} /> : null}
        </ViewPane>
        <ViewPane id="settings" active={view === "settings"}>
          {visited.settings ? <SettingsView active={view === "settings"} /> : null}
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
    </ConfirmProvider>
  );
}
