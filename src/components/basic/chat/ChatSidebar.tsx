"use client";

import { Button } from "@/components/ui/button";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ChatSession } from "@/lib/chat-sessions";
import { Code2, Globe } from "lucide-react";
import { Icon } from "./icons";
import { SessionRow } from "@/components/chat/parity/SessionActions";

type Props = {
  sessions: ChatSession[];
  sidebarOpen: boolean;
  railCollapsed: boolean;
  onToggleRail: () => void;
  onNewChat: () => void;
  onOpenSession: (s: ChatSession) => void;
  onClose: () => void;
  onDeleted?: (s: ChatSession) => void;
};

/** History rail: new chat, recent sessions, links, logout. Fixed drawer on
 * mobile, collapsible rail on desktop. */
export function ChatSidebar({ sessions, sidebarOpen, railCollapsed, onToggleRail, onNewChat, onOpenSession, onClose, onDeleted }: Props) {
  const router = useRouter();
  return (
    <nav
      // Docking breakpoint aligned with the os skin (lg, not md) so tablet
      // widths behave identically in both UIs.
      className={`fixed inset-y-0 left-0 z-40 flex w-72 max-w-[88vw] flex-col bg-background transition-all lg:static lg:translate-x-0 ${
        railCollapsed ? "lg:w-16" : "lg:w-72"
      } border-r border-border ${sidebarOpen ? "translate-x-0" : "-translate-x-full"}`}
    >
      <div className="flex h-14 items-center gap-1 px-3 pt-3">
        <Button variant="bare" size="none"
          onClick={onToggleRail}
          className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted hover:bg-surface-hover lg:flex"
          data-tip={railCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-label={railCollapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          <Icon.Panel className="h-5 w-5" />
        </Button>
        {!railCollapsed && (
          <span className="flex items-center gap-2 pl-1 text-lg font-medium text-foreground">
            <Icon.Spark className="h-6 w-6 text-accent" />
            JARVIS
          </span>
        )}
      </div>
      <Button variant="bare" size="none"
        onClick={onNewChat}
        data-tip="New chat"
        aria-label="New chat"
        className={`mx-3 mt-2 flex h-10 items-center gap-3 rounded-full border border-border px-4 text-sm font-medium text-foreground hover:bg-surface-hover ${
          railCollapsed ? "lg:mx-auto lg:w-10 lg:justify-center lg:px-0" : ""
        }`}
      >
        <Icon.Compose className="h-5 w-5 shrink-0" />
        {!railCollapsed && "New chat"}
      </Button>
      <div className={`mt-6 flex-1 overflow-y-auto px-3 ${railCollapsed ? "lg:hidden" : ""}`}>
        {sessions.length > 0 && (
          <p className="mb-2 ml-3 text-sm font-medium text-muted">Recent</p>
        )}
        <ul>
          {sessions.slice(0, 8).map((s) => (
            <li key={s.title} className="text-muted">
              <SessionRow session={s} onDeleted={(x) => onDeleted?.(x)}>
                <Button variant="bare" size="none"
                  onClick={() => onOpenSession(s)}
                  className="mb-1 w-full truncate rounded-full px-3 py-2 text-left text-sm text-foreground hover:bg-surface-hover"
                  data-tip={s.title}
                  aria-label={s.title}
                >
                  {s.title}
                </Button>
              </SessionRow>
            </li>
          ))}
        </ul>
      </div>
      <div className={`border-t border-border p-3 ${railCollapsed ? "lg:px-2" : ""}`}>
        <Link
          href="/basic/code"
          className={`flex items-center gap-3 rounded-full px-3 py-2.5 text-sm text-foreground hover:bg-surface-hover ${
            railCollapsed ? "lg:justify-center" : ""
          }`}
          onClick={onClose}
        >
          <Code2 className="h-5 w-5 shrink-0 text-accent" />
          {!railCollapsed && "Code Studio"}
        </Link>
        <Link
          href="/basic/browser"
          className={`flex items-center gap-3 rounded-full px-3 py-2.5 text-sm text-foreground hover:bg-surface-hover ${
            railCollapsed ? "md:justify-center" : ""
          }`}
          onClick={onClose}
        >
          <Globe className="h-5 w-5 shrink-0 text-emerald-400" />
          {!railCollapsed && "Agent Browser"}
        </Link>
        <Link
          href="/os"
          className={`flex items-center gap-3 rounded-full px-3 py-2 text-sm text-foreground hover:bg-surface-hover ${
            railCollapsed ? "lg:justify-center" : ""
          }`}
          onClick={onClose}
        >
          <Icon.ArrowUpRight className="h-5 w-5 shrink-0 text-muted" />
          {!railCollapsed && "OS UI"}
        </Link>
        <Link
          href="/basic/data"
          className={`flex items-center gap-3 rounded-full px-3 py-2 text-sm text-foreground hover:bg-surface-hover ${
            railCollapsed ? "lg:justify-center" : ""
          }`}
          onClick={onClose}
        >
          <Icon.Database className="h-5 w-5 shrink-0 text-muted" />
          {!railCollapsed && "My data"}
        </Link>
        <Link
          href="/basic/settings"
          className={`flex items-center gap-3 rounded-full px-3 py-2 text-sm text-foreground hover:bg-surface-hover ${
            railCollapsed ? "lg:justify-center" : ""
          }`}
          onClick={onClose}
        >
          <Icon.Settings className="h-5 w-5 shrink-0 text-muted" />
          {!railCollapsed && "Settings & help"}
        </Link>
        <Button variant="bare" size="none"
          onClick={() => {
            // Navigate regardless: a network failure during logout must still
            // return the user to the login screen.
            void fetch("/api/auth/logout", { method: "POST" })
              .catch(() => {})
              .finally(() => {
                router.replace("/login");
                router.refresh();
              });
          }}
          className={`flex w-full items-center gap-3 rounded-full px-3 py-2 text-sm text-muted hover:bg-surface-hover hover:text-foreground ${
            railCollapsed ? "lg:justify-center" : ""
          }`}
        >
          <Icon.Close className="h-5 w-5 shrink-0 text-muted" />
          {!railCollapsed && "Logout"}
        </Button>
      </div>
    </nav>
  );
}
