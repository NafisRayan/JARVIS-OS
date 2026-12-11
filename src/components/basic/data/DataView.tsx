"use client";

import { useState } from "react";
import Link from "next/link";
import { Menu } from "lucide-react";
import { cn } from "@/lib/cn";
import { Pane, TopicList } from "../settings/fields";
import { AutomationsSection } from "./sections/AutomationsSection";
import { EventsSection } from "./sections/EventsSection";
import { HistorySection } from "./sections/HistorySection";
import { MemoriesSection } from "./sections/MemoriesSection";
import { NotesSection } from "./sections/NotesSection";
import { RemindersSection } from "./sections/RemindersSection";
import { TodosSection } from "./sections/TodosSection";

type DataTopicId =
  | "todos"
  | "notes"
  | "memories"
  | "reminders"
  | "events"
  | "history"
  | "automations";

type DataTopic = { id: DataTopicId; label: string; sub: string };

/** Personal data in the /basic shell, laid out like /basic/settings: sticky
 * topic sidebar (desktop) / drawer (mobile), one section at a time in the
 * content pane. Same section structure as /os's data view, /basic skin. */
export function DataView() {
  const [topic, setTopic] = useState<DataTopicId>("todos");
  const [drawerOpen, setDrawerOpen] = useState(false);

  const topics: DataTopic[] = [
    { id: "todos", label: "To-dos", sub: "checklist" },
    { id: "notes", label: "Notes", sub: "saved notes" },
    { id: "memories", label: "Memory", sub: "what JARVIS remembers" },
    { id: "reminders", label: "Reminders", sub: "time-based alerts" },
    { id: "events", label: "Events", sub: "calendar" },
    { id: "history", label: "Chat history", sub: "search + export" },
    { id: "automations", label: "Automations", sub: "IF-THEN rules" },
  ];

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 md:px-6 md:py-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setDrawerOpen(true)}
            aria-label="Show data topics"
            className="flex size-10 items-center justify-center rounded-full text-muted hover:bg-surface-hover md:hidden"
          >
            <Menu className="size-5" />
          </button>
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

      {drawerOpen && (
        <div className="fixed inset-0 z-30 bg-black/40 md:hidden" onClick={() => setDrawerOpen(false)} />
      )}
      <nav
        aria-label="Data topics"
        className={cn(
          "fixed inset-y-0 left-0 z-40 flex w-72 flex-col bg-background p-3 transition-transform md:hidden",
          drawerOpen ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <p className="mb-2 px-3 text-sm font-medium text-muted">Topics</p>
        <TopicList
          topics={topics}
          active={topic}
          onPick={(id) => {
            setTopic(id);
            setDrawerOpen(false);
          }}
        />
      </nav>

      <div className="mt-4 flex flex-col gap-5 md:mt-6 md:flex-row md:gap-8">
        {/* desktop sidebar */}
        <nav aria-label="Data topics" className="hidden w-60 shrink-0 md:block">
          <div className="sticky top-8 flex flex-col gap-0.5">
            <TopicList topics={topics} active={topic} onPick={setTopic} />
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
          </Pane>
        </div>
      </div>
    </div>
  );
}
