"use client";

import { useState } from "react";
import { Download, MoreHorizontal, Trash2 } from "lucide-react";
import type { ChatSession } from "@/lib/chat-sessions";
import { firstText } from "@/lib/chat-sessions";
import { useSwipeDelete } from "./ChatExtras";
import { useConfirm } from "./ui";
import { Button } from "@/components/ui/button";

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
  const [open, setOpen] = useState(false);
  const confirm = useConfirm();
  async function remove() {
    if (!(await confirm({ title: "Delete chat?", body: `“${session.title || "this chat"}” and its messages will be removed.`, confirmLabel: "Delete", danger: true }))) return;
    if (await deleteSession(session)) onDeleted(session);
    setOpen(false);
  }
  function exportMd() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([sessionMarkdown(session)], { type: "text/markdown" }));
    a.download = `${(session.title || "chat").replace(/[^\w\- ]/g, "").slice(0, 40) || "chat"}.md`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    setOpen(false);
  }
  const swipe = useSwipeDelete(() => void remove());
  return (
    <div className="group relative flex items-center" {...swipe}>
      <div className="min-w-0 flex-1">{children}</div>
      <Button
        variant="bare"
        size="none"
        type="button"
        aria-label="Chat options"
        onClick={() => setOpen((o) => !o)}
         // Touch devices have no hover: the kebab stays visible (dimmed) and
         // grows to the 40px touch floor.
         className="ml-1 shrink-0 rounded-full p-2 opacity-0 transition-opacity group-hover:opacity-70 focus:opacity-100 [@media(hover:none)]:size-10 [@media(hover:none)]:opacity-60"
      >
        <MoreHorizontal className="size-4" />
      </Button>
      {open && (
        <div className="absolute top-full right-0 z-50 mt-1 w-40 rounded-xl border border-white/15 bg-neutral-900 p-1 text-sm text-white shadow-xl">
          <Button variant="bare" size="none" type="button" onClick={exportMd} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 hover:bg-white/10">
            <Download className="size-4" /> Export .md
          </Button>
          <Button variant="bare" size="none" type="button" onClick={() => void remove()} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-red-300 hover:bg-white/10">
            <Trash2 className="size-4" /> Delete
          </Button>
        </div>
      )}
    </div>
  );
}
