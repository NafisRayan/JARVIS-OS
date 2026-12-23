"use client";

import { useState } from "react";
import { Download, MoreHorizontal, Trash2 } from "lucide-react";
import type { ChatSession } from "@/lib/chat-sessions";
import { firstText } from "@/lib/chat-sessions";
import { useSwipeDelete } from "./ChatExtras";
import { useConfirm } from "@/components/shared/confirm";
import { useCloseOnLeave } from "@/hooks/useCloseOnLeave";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

/** Markdown transcript of one session. */
export function sessionMarkdown(s: ChatSession): string {
  return [`# ${s.title || "Chat"}`, "", ...s.messages.map((m) => `**${m.role === "user" ? "You" : "JARVIS"}:** ${firstText(m)}`)].join("\n\n");
}

export async function deleteSession(s: ChatSession): Promise<boolean> {
  const ids = s.messages.map((m) => m.id).filter((id) => id && !id.startsWith("legacy-"));
  if (!ids.length) return true;
  const res = await fetch("/api/history", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids }) });
  return res.ok;
}

/** Per-session menu (export / delete) + swipe-left-to-delete on touch (Task 2.7). */
export function SessionRow({
  session,
  onDeleted,
  children,
}: {
  session: ChatSession;
  onDeleted: (s: ChatSession) => void;
  children: React.ReactNode;
}) {
  const confirm = useConfirm();
  async function remove() {
    if (!(await confirm({ title: "Delete chat?", body: `“${session.title || "this chat"}” and its messages will be removed.`, confirmLabel: "Delete", danger: true }))) return;
    if (await deleteSession(session)) onDeleted(session);
  }
  function exportMd() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([sessionMarkdown(session)], { type: "text/markdown" }));
    a.download = `${(session.title || "chat").replace(/[^\w\- ]/g, "").slice(0, 40) || "chat"}.md`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  const [menuOpen, setMenuOpen] = useState(false);
  useCloseOnLeave(menuOpen, () => setMenuOpen(false));
  const swipe = useSwipeDelete(() => void remove());
  return (
    <div className="group flex items-center gap-1" {...swipe}>
      <div className="min-w-0 flex-1">{children}</div>
      <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Chat options"
            // Revealed on row hover or focus; touch devices have no hover, so
            // it stays visible there.
            className="[@media(hover:hover)]:opacity-0 group-hover:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100"
          >
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={exportMd}>
            <Download aria-hidden /> Export .md
          </DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onSelect={() => void remove()}>
            <Trash2 aria-hidden /> Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
