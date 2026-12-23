"use client";

import { Button } from "@/components/ui/button";
import { useState } from "react";
import Link from "next/link";
import { Menu } from "lucide-react";
import { ConfirmProvider } from "@/components/chat/parity/ui";
import { Pane, TopicList, TopicsDrawer } from "../settings/fields";
import { AutomationsSection } from "./sections/AutomationsSection";
import { EventsSection } from "./sections/EventsSection";
import { HistorySection } from "./sections/HistorySection";
import { MemoriesSection } from "./sections/MemoriesSection";
import { NotesSection } from "./sections/NotesSection";
import { RemindersSection } from "./sections/RemindersSection";
import { TodosSection } from "./sections/TodosSection";
import * as basicKit from "../settings/fields";
import { GallerySection, InboxSection, WriteSection } from "@/components/chat/parity/DataPanels";
import { Checklist, useSetup } from "@/components/chat/parity/Onboarding";

type DataTopicId =
  | "todos"
  | "notes"
  | "memories"
  | "reminders"
  | "events"
  | "history"
  | "automations" | "gallery" | "inbox" | "write" | "start";

type DataTopic = { id: DataTopicId; label: string; sub: string };

const TOPICS: DataTopic[] = [
  { id: "todos", label: "To-dos", sub: "checklist" },
  { id: "notes", label: "Notes", sub: "saved notes" },
  { id: "memories", label: "Memory", sub: "what JARVIS remembers" },
  { id: "reminders", label: "Reminders", sub: "time-based alerts" },
  { id: "events", label: "Events", sub: "calendar" },
  { id: "history", label: "Chat history", sub: "search + export" },
  { id: "automations", label: "Automations", sub: "IF-THEN rules" },
  { id: "gallery", label: "Gallery", sub: "generated images" },
  { id: "inbox", label: "Device inbox", sub: "clipboard & files" },
  { id: "write", label: "Write", sub: "improve & translate" },
  { id: "start", label: "Getting started", sub: "setup checklist" },
];

/** Personal data in the /basic shell, laid out like /basic/settings: sticky
 * topic sidebar (desktop) / drawer (mobile), one section at a time in the
 * content pane. Same section structure as /os's data view, /basic skin. */
export function DataView() {
  const [setup] = useSetup();
  const [topic, setTopic] = useState<DataTopicId>("todos");
  const [drawerOpen, setDrawerOpen] = useState(false);

  return (
    <ConfirmProvider
      panelClassName="border border-border bg-surface text-foreground shadow-xl"
      confirmClassName="bg-red-600 hover:bg-red-500"
    >
    <div className="mx-auto w-full max-w-6xl px-4 py-6 md:px-6 md:py-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Button variant="bare" size="none"
            onClick={() => setDrawerOpen(true)}
            aria-label="Show data topics"
            className="flex size-10 items-center justify-center rounded-full text-muted hover:bg-surface-hover lg:hidden"
          >
            <Menu className="size-5" />
          </Button>
          <h1 className="text-heading text-foreground">My data</h1>
        </div>
        <div className="flex items-center gap-4">
          <a href="/os" className="text-sm text-muted hover:text-foreground">
            OS UI ↗
          </a>
          <Link href="/basic" className="text-sm text-muted hover:text-foreground">
            ← Back to chat
          </Link>
        </div>
      </div>
      <p className="mt-1 text-xs text-muted">
        Deletes show an UNDO for a few seconds. Everything here is also reachable by asking JARVIS in chat.
      </p>

      <TopicsDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        label="Data topics"
        topics={TOPICS}
        active={topic}
        onPick={(id) => {
          setTopic(id);
          setDrawerOpen(false);
        }}
      />

      <div className="mt-4 flex flex-col gap-5 lg:mt-6 lg:flex-row lg:gap-8">
        {/* desktop sidebar */}
        <nav aria-label="Data topics" className="hidden w-60 shrink-0 lg:block">
          <div className="sticky top-8 flex flex-col gap-0.5">
            <TopicList topics={TOPICS} active={topic} onPick={setTopic} />
          </div>
        </nav>

        {/* content pane */}
        <div className="min-w-0 flex-1">
          <Pane key={topic}>
            {topic === "todos" && <TodosSection active />}
            {topic === "notes" && <NotesSection active />}
            {topic === "memories" && <MemoriesSection active />}
            {topic === "reminders" && <RemindersSection active />}
            {topic === "events" && <EventsSection active />}
            {topic === "history" && <HistorySection />}
            {topic === "automations" && <AutomationsSection active />}
            {topic === "gallery" && <GallerySection kit={basicKit} />}
            {topic === "inbox" && <InboxSection kit={basicKit} />}
            {topic === "write" && <WriteSection kit={basicKit} />}
            {topic === "start" && (setup ? <Checklist setup={setup} /> : null)}
          </Pane>
        </div>
      </div>
    </div>
    </ConfirmProvider>
  );
}
