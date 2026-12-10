"use client";

import Link from "next/link";
import { AutomationsSection } from "@/components/os/data/AutomationsSection";
import { EventsSection } from "@/components/os/data/EventsSection";
import { HistorySection } from "@/components/os/data/HistorySection";
import { MemoriesSection } from "@/components/os/data/MemoriesSection";
import { NotesSection } from "@/components/os/data/NotesSection";
import { RemindersSection } from "@/components/os/data/RemindersSection";
import { TodosSection } from "@/components/os/data/TodosSection";

/** My data in the /basic shell — renders the same section components as the /os
 * data view (one source of truth for logic, undo, and states). Sections are
 * /os-styled; the shell stays /basic. */
export default function DataPage() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 md:px-6 md:py-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-heading text-foreground">My data</h1>
        <div className="flex items-center gap-4 text-sm">
          <a href="/os" className="text-muted hover:text-foreground">
            OS UI ↗
          </a>
          <Link href="/basic" className="text-muted hover:text-foreground">
            ← Back to chat
          </Link>
        </div>
      </div>
      <p className="mt-1 text-xs text-muted">
        Deletes show an UNDO for a few seconds. Everything here is also reachable by asking JARVIS in chat.
      </p>

      <div className="mt-6 grid grid-cols-1 items-start gap-5 lg:grid-cols-2 xl:grid-cols-3">
        <TodosSection active />
        <NotesSection active />
        <MemoriesSection active />
        <RemindersSection active />
        <EventsSection active />
        <HistorySection />
        <AutomationsSection active />
      </div>
    </div>
  );
}
