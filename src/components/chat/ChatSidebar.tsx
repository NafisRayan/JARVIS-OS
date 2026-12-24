"use client";

import { useRouter } from "next/navigation";
import { LogOut, PanelLeftClose, Plus } from "lucide-react";
import { cn } from "@/lib/cn";
import type { ChatSession } from "@/lib/chat-sessions";
import { SessionRow } from "@/components/chat/parity/SessionActions";
import { Hint, IconButton, Tip } from "@/components/shared/kit";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";

type ListProps = {
  sessions: ChatSession[];
  activeSessionId: string | null;
  onNew: () => void;
  onOpen: (s: ChatSession) => void;
  onDeleted?: (s: ChatSession) => void;
};

type Props = ListProps & {
  /** lg+: docked column, collapsible. */
  desktopOpen: boolean;
  /** < lg: slide-in drawer. */
  drawerOpen: boolean;
  onCloseDesktop: () => void;
  onCloseDrawer: () => void;
};

/** Session history. A docked column on desktop; a Sheet on phones and
 * tablets. The bottom padding leaves room for the docked pill nav. */
export function ChatSidebar({ desktopOpen, drawerOpen, onCloseDesktop, onCloseDrawer, ...list }: Props) {
  return (
    <>
      <Sheet open={drawerOpen} onOpenChange={(open) => !open && onCloseDrawer()}>
        <SheetContent side="left" aria-describedby={undefined} className="pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
          <SheetHeader>
            <SheetTitle>Chat history</SheetTitle>
          </SheetHeader>
          <div className="flex min-h-0 flex-1 flex-col gap-[15px] px-5 pb-5">
            <SidebarBody
              {...list}
              onNew={() => {
                list.onNew();
                onCloseDrawer();
              }}
              onOpen={(s) => {
                list.onOpen(s);
                onCloseDrawer();
              }}
            />
          </div>
        </SheetContent>
      </Sheet>

      <aside
        aria-label="Chat history"
        inert={!desktopOpen}
        className={cn(
          // The aside itself never scrolls: header and the log-out footer stay
          // pinned; only the session list scrolls.
          "hidden w-[324px] shrink-0 flex-col gap-4 overflow-hidden border-r border-hairline-soft px-[15px] pt-6 pb-[calc(76px+env(safe-area-inset-bottom))] transition-[margin,opacity] duration-300 lg:flex",
          // Collapses by negative margin so the chat column widens smoothly.
          !desktopOpen && "-ml-[324px] opacity-0",
        )}
      >
        <SidebarBody
          {...list}
          collapse={
            <IconButton label="Hide sidebar" onClick={onCloseDesktop}>
              <PanelLeftClose />
            </IconButton>
          }
        />
      </aside>
    </>
  );
}

function SidebarBody({ sessions, activeSessionId, onNew, onOpen, onDeleted, collapse }: ListProps & { collapse?: React.ReactNode }) {
  const router = useRouter();
  return (
    <>
      <div className="flex items-center gap-2">
        <Button variant="secondary" className="flex-1" onClick={onNew}>
          <Plus aria-hidden /> New session
        </Button>
        {collapse}
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto">
        <h2 className="px-3 text-xs font-medium text-muted-foreground">Recent</h2>
        {sessions.length === 0 && <Hint className="px-3">No sessions yet</Hint>}
        <ul className="flex flex-col gap-0.5">
          {sessions.map((s, i) => {
            const active = s.messages[0]?.id === activeSessionId;
            const title = s.title || "Untitled";
            return (
              // Key by first-message id with an index tiebreaker (QA-10): two
              // sessions can share a title, and legacy rows can share ids.
              <li key={`${s.messages[0]?.id ?? s.title}-${i}`}>
                <SessionRow session={s} onDeleted={(x) => onDeleted?.(x)}>
                  <Tip label={title} side="right">
                    <Button
                      variant={active ? "secondary" : "ghost"}
                      aria-current={active ? "true" : undefined}
                      onClick={() => onOpen(s)}
                      className="w-full justify-start"
                    >
                      <span className="truncate">{title}</span>
                    </Button>
                  </Tip>
                </SessionRow>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="shrink-0 border-t border-hairline-soft pt-2 lg:mb-2">
        <Button
          variant="ghost"
          className="w-full justify-start"
          onClick={() => {
            void fetch("/api/auth/logout", { method: "POST" })
              .catch(() => {})
              .then(() => {
                router.replace("/login");
                router.refresh();
              });
          }}
        >
          <LogOut aria-hidden /> Log out
        </Button>
      </div>
    </>
  );
}
