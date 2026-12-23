"use client";

import { useRouter } from "next/navigation";
import { ChevronLeft, Plus } from "lucide-react";
import { cn } from "@/lib/cn";
import type { ChatSession } from "@/lib/chat-sessions";
import { SessionRow } from "@/components/chat/parity/SessionActions";
import { Button } from "@/components/ui/button";

type Props = {
  sessions: ChatSession[];
  activeSessionId: string | null;
  /** lg+: docked column, collapsible. */
  desktopOpen: boolean;
  /** < lg: slide-in drawer. */
  drawerOpen: boolean;
  onCloseDesktop: () => void;
  onCloseDrawer: () => void;
  onNew: () => void;
  onOpen: (s: ChatSession) => void;
  onDeleted?: (s: ChatSession) => void;
};

/** Session history. A docked column on desktop; a drawer with backdrop on
 * phones and tablets. The bottom padding leaves room for the docked pill nav. */
export function ChatSidebar(p: Props) {
  const router = useRouter();
  const pickAndClose = (fn: () => void) => () => {
    fn();
    p.onCloseDrawer();
  };

  return (
    <>
      <Button
        variant="bare"
        size="none"
        aria-label="Close history"
        tabIndex={-1}
        onClick={p.onCloseDrawer}
        className={cn(
          "fixed inset-0 z-40 bg-black/60 backdrop-blur-sm transition-opacity duration-300 lg:hidden",
          p.drawerOpen ? "opacity-100" : "pointer-events-none opacity-0",
        )}
      />
      <aside
        aria-label="Chat history"
        inert={!p.drawerOpen && !p.desktopOpen}
        className={cn(
          // The aside itself never scrolls: header and the LOG OUT footer stay
          // pinned; only the session list below scrolls (overflow on the
          // middle section). Scrolling the whole column dragged the chrome
          // and the fixed dock out of view on phones.
          "flex w-[300px] max-w-[85vw] shrink-0 flex-col gap-1.5 overflow-hidden border-r border-os-hairline bg-os-bg px-3.5 lg:w-[324px]",
          "pt-[max(24px,env(safe-area-inset-top))] pb-[calc(24px+env(safe-area-inset-bottom))] lg:pt-10 lg:pb-[calc(76px+env(safe-area-inset-bottom))]",
          // < lg: off-canvas drawer
          "fixed inset-y-0 left-0 z-50 transition-[translate,margin,opacity] duration-450 ease-os",
          p.drawerOpen ? "translate-x-0" : "-translate-x-full",
          // lg+: in-flow column that collapses by negative margin
          "lg:static lg:z-auto lg:translate-x-0",
          p.desktopOpen ? "lg:ml-0 lg:opacity-100" : "lg:-ml-[324px] lg:opacity-0",
        )}
      >
        <div className="flex items-center gap-2">
          <Button
            variant="bare"
            size="none"
            onClick={pickAndClose(p.onNew)}
            className="flex flex-1 items-center gap-2 rounded-full border border-os-hairline px-[18px] py-3 text-left font-os-mono text-xs tracking-[0.08em] whitespace-nowrap transition-colors duration-250 hover:border-os-bright"
          >
            <Plus aria-hidden className="size-3.5" /> NEW SESSION
          </Button>
          <Button
            variant="bare"
            size="none"
            data-tip="Hide sidebar"
            aria-label="Hide sidebar"
            onClick={() => {
              p.onCloseDesktop();
              p.onCloseDrawer();
            }}
            className="flex size-[38px] shrink-0 items-center justify-center rounded-full border border-os-hairline text-os-grey-2 transition-colors hover:border-os-bright hover:text-os-bright"
          >
            <ChevronLeft className="size-4" />
          </Button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto os-scrollbar">
          <h2 className="mt-4 shrink-0 px-1.5 pt-1.5 pb-0.5 font-os-mono text-[11px] tracking-widest text-os-grey-2">RECENT</h2>
          {p.sessions.length === 0 && (
            <p className="px-2.5 pb-2 font-os-mono text-[10px] tracking-[0.05em] text-os-grey">NO SESSIONS YET</p>
          )}
          <ul className="flex flex-col gap-0.5">
          {p.sessions.map((s, i) => {
            const active = s.messages[0]?.id === p.activeSessionId;
            return (
              // Key by first-message id with an index tiebreaker (QA-10): two
              // sessions can share a title, and legacy rows can share ids.
              <li key={`${s.messages[0]?.id ?? s.title}-${i}`} className="text-os-soft">
                <SessionRow session={s} onDeleted={(x) => p.onDeleted?.(x)}>
                <Button
                  variant="bare"
                  size="none"
                  data-tip={s.title || "Untitled"}
                  aria-label={s.title || "Untitled"}
                  aria-current={active ? "true" : undefined}
                  onClick={pickAndClose(() => p.onOpen(s))}
                  className={cn(
                    "w-full truncate rounded-lg px-2.5 py-[9px] text-left text-[15px] transition-colors duration-200",
                    active ? "bg-os-bright/10 text-os-bright" : "text-os-soft hover:bg-os-bright/[0.06]",
                  )}
                >
                  {s.title || "Untitled"}
                </Button>
                </SessionRow>
              </li>
            );
          })}
          </ul>
        </div>

        <div className="shrink-0 border-t border-os-hairline pt-2 lg:mb-2">
          <Button
            variant="bare"
            size="none"
            onClick={() => {
              void fetch("/api/auth/logout", { method: "POST" })
                .catch(() => {})
                .then(() => {
                  router.replace("/login");
                  router.refresh();
                });
            }}
            className="w-full rounded-lg px-2.5 py-2 text-left font-os-mono text-[11px] tracking-[0.08em] text-os-grey-2 transition-colors duration-250 hover:text-os-bright"
          >
            LOG OUT
          </Button>
        </div>
      </aside>
    </>
  );
}
