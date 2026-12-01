"use client";

import { cn } from "@/lib/cn";
import { AutomationsSection } from "./AutomationsSection";
import { EventsSection } from "./EventsSection";
import { HistorySection } from "./HistorySection";
import { MemoriesSection } from "./MemoriesSection";
import { NotesSection } from "./NotesSection";
import { RemindersSection } from "./RemindersSection";
import { TodosSection } from "./TodosSection";

/** Personal data: to-dos, notes, memory, reminders, events, chat history and
 * automations. Each section loads its own list the first time the view opens
 * and refreshes only itself after a change. */
export function DataView({ active }: { active: boolean }) {
  return (
    <div
      className={cn(
        "h-full overflow-y-auto px-5 pt-[max(32px,env(safe-area-inset-top))] no-scrollbar sm:px-11 md:pt-10",
        "pb-[calc(190px+env(safe-area-inset-bottom))] md:pb-[110px]",
        active && "motion-safe:animate-os-fade-in",
      )}
    >
      <header className="mb-8 md:mb-11 md:pr-[440px]">
        <span className="mb-3.5 block font-os-mono text-[11px] tracking-widest text-[#cfcfcf]">PERSONAL</span>
        <h1 className="text-[clamp(36px,5vw,72px)] leading-[0.94] font-medium tracking-[-0.028em] uppercase">Data</h1>
      </header>

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2 2xl:grid-cols-3">
        <TodosSection active={active} />
        <NotesSection active={active} />
        <MemoriesSection active={active} />
        <RemindersSection active={active} />
        <EventsSection active={active} />
        <HistorySection />
        <AutomationsSection active={active} />
      </div>
    </div>
  );
}
