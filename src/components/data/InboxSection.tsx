"use client";

import { useCallback, useEffect, useState } from "react";
import { Copy, Download, ExternalLink, Paperclip, Trash2 } from "lucide-react";
import { api } from "@/components/chat/parity/kit";
import { FilePick } from "@/components/shared/file-pick";
import { Hint, IconButton, List, SectionCard, Status } from "@/components/shared/kit";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/data-api";
import { useT } from "@/lib/i18n";
import { DataRow, Meta } from "./rows";

type Item = { id: number; kind: "text" | "url" | "image" | "file"; content: string; name: string; createdAt: string; consumedAt: string | null };

/** Device inbox (7.2): clipboard text, links and files between paired devices. */
export function InboxSection() {
  const t = useT();
  const [items, setItems] = useState<Item[]>([]);
  const [status, setStatus] = useState("");
  const load = useCallback(async () => {
    setItems((await api<{ items: Item[] }>("/api/inbox").catch(() => ({ items: [] }))).items);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- mount-time fetch / external sync
    void load();
    const onFocus = () => void load();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [load]);

  async function sendClipboard() {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) return setStatus("Clipboard is empty.");
      await api("/api/inbox", { method: "POST", json: { text } });
      setStatus("Sent to your other devices.");
      await load();
    } catch {
      setStatus("Clipboard access was blocked — paste into the box instead.");
    }
  }

  async function sendFile(file: File) {
    const form = new FormData();
    form.append("file", file);
    const res = await fetch("/api/inbox", { method: "POST", body: form });
    setStatus(res.ok ? `Sent ${file.name}` : "Send failed");
    await load();
  }

  async function copy(it: Item) {
    await navigator.clipboard.writeText(it.content).catch(() => {});
    setStatus("Copied.");
  }

  return (
    <SectionCard
      title={t("inbox.title")}
      description="Send clipboard text, links or files between your paired devices. Items disappear after 24 hours."
    >
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => void sendClipboard()}>{t("inbox.send")}</Button>
        <FilePick onFiles={([file]) => void sendFile(file)}>Send file</FilePick>
      </div>
      {items.length === 0 ? (
        <Hint>Inbox empty.</Hint>
      ) : (
        <List>
          {items.map((it) => {
            const isFile = it.kind === "image" || it.kind === "file";
            return (
              <DataRow
                key={it.id}
                action={
                  <div className="flex shrink-0">
                    {it.kind === "url" && (
                      <IconButton label="Open" asChild>
                        <a href={it.content} target="_blank" rel="noreferrer noopener">
                          <ExternalLink aria-hidden />
                        </a>
                      </IconButton>
                    )}
                    {isFile ? (
                      <IconButton label="Download" asChild>
                        <a href={`/api/inbox/${it.id}`}>
                          <Download aria-hidden />
                        </a>
                      </IconButton>
                    ) : (
                      <IconButton label="Copy" onClick={() => void copy(it)}>
                        <Copy aria-hidden />
                      </IconButton>
                    )}
                    <IconButton label="Delete" onClick={() => void api(`/api/inbox/${it.id}`, { method: "DELETE" }).then(load)}>
                      <Trash2 aria-hidden />
                    </IconButton>
                  </div>
                }
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  {isFile && <Paperclip aria-hidden className="size-4 shrink-0" />}
                  <span className="truncate">{isFile ? it.name : it.content}</span>
                </span>
                <Meta>{formatDate(it.createdAt)}</Meta>
              </DataRow>
            );
          })}
        </List>
      )}
      <Status>{status}</Status>
    </SectionCard>
  );
}
