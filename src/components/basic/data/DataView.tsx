"use client";

import Link from "next/link";
import { AutomationsSection } from "./sections/AutomationsSection";
import { EventsSection } from "./sections/EventsSection";
import { HistorySection } from "./sections/HistorySection";
import { MemoriesSection } from "./sections/MemoriesSection";
import { NotesSection } from "./sections/NotesSection";
import { RemindersSection } from "./sections/RemindersSection";
import { TodosSection } from "./sections/TodosSection";

/** Personal data in the /basic shell — same section structure as /os's data
 * view, in the /basic skin. Each section loads its own list the first time
 * it renders and refreshes only itself after a change. */
export function DataView() {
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
