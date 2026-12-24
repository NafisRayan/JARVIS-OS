"use client";

import { Checklist, useSetup } from "@/components/chat/parity/Onboarding";
import { AutomationsSection } from "./AutomationsSection";
import { EventsSection } from "./EventsSection";
import { GallerySection } from "./GallerySection";
import { PageTitle } from "@/components/shared/kit";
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
        "h-full overflow-y-auto px-[15px] pt-[max(24px,env(safe-area-inset-top))] no-scrollbar sm:px-[30px] sm:pt-10",
        "pb-[calc(190px+env(safe-area-inset-bottom))] md:pb-[110px]",
        active && "motion-safe:animate-in motion-safe:fade-in",
      )}
    >
      <div className="mx-auto flex max-w-[1199px] flex-col gap-10">
        <PageTitle className="pt-16 sm:pt-0">Data</PageTitle>

        {/* CSS columns have no row gap, so the cards carry a bottom margin. */}
        <div className="-mb-5 columns-1 gap-5 min-[810px]:columns-2 [&>*]:mb-5 [&>*]:break-inside-avoid">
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
