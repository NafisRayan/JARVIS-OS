"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { Checklist, useSetup } from "@/components/chat/parity/Onboarding";
import { AutomationsSection } from "@/components/data/AutomationsSection";
import { EventsSection } from "@/components/data/EventsSection";
import { GallerySection } from "@/components/data/GallerySection";
import { HistorySection } from "@/components/data/HistorySection";
import { InboxSection } from "@/components/data/InboxSection";
import { MemoriesSection } from "@/components/data/MemoriesSection";
import { NotesSection } from "@/components/data/NotesSection";
import { RemindersSection } from "@/components/data/RemindersSection";
import { TodosSection } from "@/components/data/TodosSection";
import { WriteSection } from "@/components/data/WriteSection";
import { Hint, SectionCard } from "@/components/shared/kit";
import { TopicNav, TopicSheet, type NavTopic } from "@/components/shared/topic-nav";
import { Button } from "@/components/ui/button";

type DataTopicId =
  | "todos"
  | "notes"
  | "memories"
  | "reminders"
  | "events"
  | "history"
  | "automations"
  | "gallery"
  | "inbox"
  | "write"
  | "start";

const TOPICS: NavTopic<DataTopicId>[] = [
  { id: "todos", label: "To-dos", sub: "checklist" },
  { id: "notes", label: "Notes", sub: "saved notes" },
  { id: "memories", label: "Memory", sub: "what JARVIS remembers" },
  { id: "reminders", label: "Reminders", sub: "time-based alerts" },
  { id: "events", label: "Events", sub: "calendar" },
  { id: "history", label: "Chat history", sub: "search + export" },
  { id: "automations", label: "Automations", sub: "if-then rules" },
  { id: "gallery", label: "Gallery", sub: "generated images" },
  { id: "inbox", label: "Device inbox", sub: "clipboard & files" },
  { id: "write", label: "Write", sub: "improve & translate" },
  { id: "start", label: "Getting started", sub: "setup checklist" },
];

/** Personal data in the /basic shell, laid out like /basic/settings: sticky
 * topic sidebar (desktop) / drawer (mobile), one section at a time. The
 * sections are the same components /os's data view shows. */
export function DataView() {
  const [setup] = useSetup();
  const [topic, setTopic] = useState<DataTopicId>("todos");
  const nav = { topics: TOPICS, active: topic, onPick: setTopic, label: "Data topics" };

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-6 md:px-6 md:py-8">
      <header className="grid gap-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <TopicSheet {...nav} />
            <h1 className="text-2xl font-semibold tracking-tight">My data</h1>
          </div>
          <div className="flex items-center gap-1">
            <Button asChild variant="ghost" size="sm">
              <a href="/os">
                OS UI <ExternalLink aria-hidden />
              </a>
            </Button>
            <Button asChild variant="ghost" size="sm">
              <Link href="/basic">
                <ArrowLeft aria-hidden /> Back to chat
              </Link>
            </Button>
          </div>
        </div>
        <Hint>Deletes show an Undo for a few seconds. Everything here is also reachable by asking JARVIS in chat.</Hint>
      </header>

      <div className="flex gap-8">
        {/* desktop sidebar */}
        <aside className="hidden w-60 shrink-0 lg:block">
          <TopicNav {...nav} className="sticky top-8" />
        </aside>

        {/* content: each section is its own card */}
        <div className="max-w-2xl min-w-0 flex-1">
          {topic === "todos" && <TodosSection active />}
          {topic === "notes" && <NotesSection active />}
          {topic === "memories" && <MemoriesSection active />}
          {topic === "reminders" && <RemindersSection active />}
          {topic === "events" && <EventsSection active />}
          {topic === "history" && <HistorySection />}
          {topic === "automations" && <AutomationsSection active />}
          {topic === "gallery" && <GallerySection />}
          {topic === "inbox" && <InboxSection />}
          {topic === "write" && <WriteSection />}
          {topic === "start" &&
            setup &&
            // The checklist renders nothing once setup is complete.
            (setup.progress >= 100 ? (
              <SectionCard title="Getting started">
                <Hint>Setup is complete.</Hint>
              </SectionCard>
            ) : (
              <Checklist setup={setup} />
            ))}
        </div>
      </div>
    </div>
  );
}
