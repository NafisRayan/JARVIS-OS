"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  Code2,
  Database,
  Globe,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Sparkle,
  SquarePen,
  type LucideIcon,
} from "lucide-react";
import { SessionRow } from "@/components/chat/parity/SessionActions";
import { IconButton } from "@/components/shared/kit";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { ChatSession } from "@/lib/chat-sessions";
import { useCloseWhenDocked } from "@/hooks/useCloseOnLeave";
import { cn } from "@/lib/cn";

type PanelProps = {
  sessions: ChatSession[];
  onNewChat: () => void;
  onOpenSession: (s: ChatSession) => void;
  onClose: () => void;
  onDeleted?: (s: ChatSession) => void;
};

type Props = PanelProps & {
  sidebarOpen: boolean;
  railCollapsed: boolean;
  onToggleRail: () => void;
};

const LINKS: ReadonlyArray<{ href: string; label: string; icon: LucideIcon }> = [
  { href: "/basic/code", label: "Code Studio", icon: Code2 },
  { href: "/basic/browser", label: "Agent Browser", icon: Globe },
  { href: "/os", label: "OS UI", icon: ArrowUpRight },
  { href: "/basic/data", label: "My data", icon: Database },
  { href: "/basic/settings", label: "Settings & help", icon: Settings },
];

/** New chat, recent sessions, links and logout: the body of both the desktop
 * rail and the mobile sheet. Collapsed shows icons only. */
function SidebarPanel({ sessions, onNewChat, onOpenSession, onClose, onDeleted, collapsed = false }: PanelProps & { collapsed?: boolean }) {
  const router = useRouter();

  function logout() {
    // Navigate regardless: a network failure during logout must still
    // return the user to the login screen.
    void fetch("/api/auth/logout", { method: "POST" })
      .catch(() => {})
      .finally(() => {
        router.replace("/login");
        router.refresh();
      });
  }

  return (
    <>
      <div className={cn("flex px-3 pb-3", collapsed && "justify-center")}>
        {collapsed ? (
          <IconButton label="New chat" side="right" variant="outline" onClick={onNewChat}>
            <SquarePen aria-hidden />
          </IconButton>
        ) : (
          <Button variant="outline" className="w-full justify-start" onClick={onNewChat}>
            <SquarePen aria-hidden /> New chat
          </Button>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-3">
        {!collapsed && sessions.length > 0 && (
          <>
            <p className="px-3 py-2 text-xs font-medium text-muted-foreground">Recent</p>
            <ul className="grid gap-1">
              {sessions.slice(0, 8).map((s) => (
                <li key={s.title} className="min-w-0">
                  <SessionRow session={s} onDeleted={(x) => onDeleted?.(x)}>
                    <Button variant="ghost" className="w-full justify-start" title={s.title} onClick={() => onOpenSession(s)}>
                      <span className="truncate">{s.title}</span>
                    </Button>
                  </SessionRow>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      <Separator />
      <div className={cn("flex flex-col gap-1 p-3", collapsed && "items-center")}>
        {LINKS.map(({ href, label, icon: Icon }) =>
          collapsed ? (
            <IconButton key={href} label={label} side="right" asChild>
              <Link href={href} onClick={onClose}>
                <Icon aria-hidden />
              </Link>
            </IconButton>
          ) : (
            <Button key={href} variant="ghost" className="justify-start" asChild>
              <Link href={href} onClick={onClose}>
                <Icon aria-hidden /> {label}
              </Link>
            </Button>
          ),
        )}
        {collapsed ? (
          <IconButton label="Logout" side="right" onClick={logout}>
            <LogOut aria-hidden />
          </IconButton>
        ) : (
          <Button variant="ghost" className="justify-start" onClick={logout}>
            <LogOut aria-hidden /> Logout
          </Button>
        )}
      </div>
    </>
  );
}

function Brand() {
  return (
    <span className="flex items-center gap-2">
      <Sparkle className="size-5" aria-hidden /> JARVIS
    </span>
  );
}

/** History sidebar: a Sheet on mobile, a collapsible rail on desktop. */
export function ChatSidebar({ sidebarOpen, railCollapsed, onToggleRail, ...panel }: Props) {
  useCloseWhenDocked(sidebarOpen, panel.onClose);
  return (
    <>
      <Sheet open={sidebarOpen} onOpenChange={(open) => !open && panel.onClose()}>
        <SheetContent side="left" className="gap-0" aria-describedby={undefined}>
          <SheetHeader>
            <SheetTitle>
              <Brand />
            </SheetTitle>
          </SheetHeader>
          <SidebarPanel {...panel} />
        </SheetContent>
      </Sheet>
      <nav
        // Docking breakpoint aligned with the os skin (lg, not md) so tablet
        // widths behave identically in both UIs.
        aria-label="Chat sidebar"
        className={cn("hidden shrink-0 flex-col border-r transition-[width] lg:flex", railCollapsed ? "w-16" : "w-72")}
      >
        <div className={cn("flex h-14 items-center px-3", railCollapsed ? "justify-center" : "justify-between")}>
          {!railCollapsed && (
            <span className="font-semibold">
              <Brand />
            </span>
          )}
          <IconButton label={railCollapsed ? "Expand sidebar" : "Collapse sidebar"} side="right" onClick={onToggleRail}>
            {railCollapsed ? <PanelLeftOpen aria-hidden /> : <PanelLeftClose aria-hidden />}
          </IconButton>
        </div>
        <SidebarPanel {...panel} collapsed={railCollapsed} />
      </nav>
    </>
  );
}
