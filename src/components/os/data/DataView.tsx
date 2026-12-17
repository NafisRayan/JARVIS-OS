"use client";

import { cn } from "@/lib/cn";
import { AutomationsSection } from "./AutomationsSection";
import { EventsSection } from "./EventsSection";
import { HistorySection } from "./HistorySection";
import { MemoriesSection } from "./MemoriesSection";
import { NotesSection } from "./NotesSection";
import { RemindersSection } from "./RemindersSection";
import { TodosSection } from "./TodosSection";
import * as osKit from "../settings/fields";
import { GallerySection, InboxSection, WriteSection } from "@/components/chat/parity/DataPanels";
import { Checklist, useSetup } from "@/components/chat/parity/Onboarding";

/** Personal data: to-dos, notes, memory, reminders, events, chat history and
 * automations. Each section loads its own list the first time the view opens
 * and refreshes only itself after a change. */
export function DataView({ active }: { active: boolean }) {
  const [setup] = useSetup();
  return (
    <div
      className={cn(
        "h-full overflow-y-auto px-5 pt-[max(32px,env(safe-area-inset-top))] no-scrollbar sm:px-11 md:pt-10",
        "pb-[calc(190px+env(safe-area-inset-bottom))] md:pb-[110px]",
        active && "motion-safe:animate-os-fade-in",
      )}
    >
      <header className="mb-8 md:mb-11">
        <span className="mb-3.5 block font-os-mono text-[11px] tracking-widest text-os-soft">PERSONAL</span>
        <h1 className="text-[clamp(36px,5vw,72px)] leading-[0.94] font-medium tracking-[-0.028em] uppercase">Data</h1>
      </header>

      <div className="columns-1 gap-5 md:columns-2 xl:columns-3 [&>*]:mb-5 [&>*]:break-inside-avoid">
        <TodosSection active={active} />
        <NotesSection active={active} />
        <MemoriesSection active={active} />
        <RemindersSection active={active} />
        <EventsSection active={active} />
        <HistorySection />
        <AutomationsSection active={active} />
        <InboxSection kit={osKit} />
        <WriteSection kit={osKit} />
        {setup && <Checklist setup={setup} />}
      </div>
      <div className="mt-5">
        <GallerySection kit={osKit} />
      </div>
    </div>
  );
}
