"use client";

import { Checklist, useSetup } from "@/components/chat/parity/Onboarding";
import { AutomationsSection } from "./AutomationsSection";
import { EventsSection } from "./EventsSection";
import { GallerySection } from "./GallerySection";
import { HistorySection } from "./HistorySection";
import { InboxSection } from "./InboxSection";
import { MemoriesSection } from "./MemoriesSection";
import { NotesSection } from "./NotesSection";
import { RemindersSection } from "./RemindersSection";
import { TodosSection } from "./TodosSection";
import { WriteSection } from "./WriteSection";
import { cn } from "@/lib/cn";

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
        active && "motion-safe:animate-in motion-safe:fade-in",
      )}
    >
      <div className="flex flex-col gap-6">
        <h1 className="text-2xl font-semibold tracking-tight">Data</h1>

        {/* CSS columns have no row gap, so the cards carry a bottom margin. */}
        <div className="-mb-6 columns-1 gap-6 md:columns-2 xl:columns-3 [&>*]:mb-6 [&>*]:break-inside-avoid">
          <TodosSection active={active} />
          <NotesSection active={active} />
          <MemoriesSection active={active} />
          <RemindersSection active={active} />
          <EventsSection active={active} />
          <HistorySection />
          <AutomationsSection active={active} />
          <InboxSection />
          <WriteSection />
          {setup && <Checklist setup={setup} />}
        </div>
        <GallerySection />
      </div>
    </div>
  );
}
