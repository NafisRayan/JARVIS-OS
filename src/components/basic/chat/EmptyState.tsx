"use client";

import { useCallback, type RefObject, type ReactNode } from "react";
import { ChevronRight, MessageSquare } from "lucide-react";
import { Hint } from "@/components/shared/kit";
import { Button } from "@/components/ui/button";
import { useDragScroll } from "@/hooks/useDragScroll";
import { useHorizontalWheel } from "@/hooks/useHorizontalWheel";
import type { ChatSession } from "@/lib/chat-sessions";
import { TOOLS, type HomeTool } from "./config";

/** Tool cards — entry points into real capabilities. */
function ToolCards({ onPick, disabled }: { onPick: (t: HomeTool) => void; disabled: boolean }) {
  const toolRowRef = useHorizontalWheel<HTMLDivElement>();
  const { attach, ...drag } = useDragScroll<HTMLDivElement>();
  // Stable merged ref: an inline arrow would re-run every render and stack
  // another wheel listener each time.
  const refs = useCallback(
    (el: HTMLDivElement | null) => {
      attach(el);
      const detachWheel = toolRowRef(el);
      return () => {
        detachWheel?.();
        attach(null);
      };
    },
    [toolRowRef, attach],
  );
  return (
    <div
      ref={refs}
      {...drag}
      className="no-scrollbar -mx-4 flex cursor-grab snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto overscroll-x-contain px-4 py-1 select-none active:cursor-grabbing md:-mx-6 md:scroll-px-6 md:px-6"
    >
      {TOOLS.map((t) => (
        <Button
          key={t.title}
          variant="outline"
          onClick={() => onPick(t)}
          disabled={disabled}
          // Multi-line button: let the height follow the text.
          className="h-auto w-48 snap-start flex-col items-start whitespace-normal"
        >
          <t.icon aria-hidden />
          <span>{t.title}</span>
          <span className="text-left font-normal text-muted-foreground">{t.subtitle}</span>
        </Button>
      ))}
    </div>
  );
}

function RecentSessions({ sessions, onOpen }: { sessions: ChatSession[]; onOpen: (s: ChatSession) => void }) {
  if (!sessions.length) return null;
  return (
    <section className="grid gap-2">
      <h3 className="text-sm font-medium">History</h3>
      <ul className="grid gap-1">
        {sessions.slice(0, 5).map((s) => (
          <li key={s.title} className="min-w-0">
            <Button variant="ghost" className="w-full" title={s.title} onClick={() => onOpen(s)}>
              <MessageSquare aria-hidden />
              <span className="min-w-0 flex-1 truncate text-left">{s.title}</span>
              <span className="font-normal text-muted-foreground">{s.messages.length} messages</span>
              <ChevronRight aria-hidden />
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

type Props = {
  mainRef: RefObject<HTMLDivElement | null>;
  greeting: string;
  composer: ReactNode;
  streaming: boolean;
  onPickTool: (t: HomeTool) => void;
  sessions: ChatSession[];
  onOpenSession: (s: ChatSession) => void;
};

/** Start screen: greeting, composer, tool cards and recent chats. */
export function EmptyState({ mainRef, greeting, composer, streaming, onPickTool, sessions, onOpenSession }: Props) {
  return (
    <main
      ref={mainRef}
      className="no-scrollbar mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col gap-8 overflow-x-hidden overflow-y-auto px-4 pt-10 pb-6 md:px-6 md:pt-20 [&>*]:shrink-0"
    >
      <section className="grid gap-1 md:text-center">
        <h2 className="text-2xl font-semibold tracking-tight">{greeting || "Good day"}, sir</h2>
        <Hint>Ask anything — or start from a card below.</Hint>
      </section>
      {composer}
      <ToolCards onPick={onPickTool} disabled={streaming} />
      <RecentSessions sessions={sessions} onOpen={onOpenSession} />
    </main>
  );
}
