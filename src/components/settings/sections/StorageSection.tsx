"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/components/chat/parity/kit";
import { useConfirm } from "@/components/shared/confirm";
import { List, ListRow, SectionCard, Status } from "@/components/shared/kit";
import { Button } from "@/components/ui/button";

type Storage = { tables: Array<{ table: string; rows: number; bytes: number }>; orphans: { chunks: number; images: number; videos: number } };

const fmtBytes = (b: number) => (b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.round(b / 1024)} KB`);

/** Rows and bytes per table, and cleanup of orphaned chunks. */
export function StorageSection() {
  const confirm = useConfirm();
  const [st, setSt] = useState<Storage | null>(null);
  const [status, setStatus] = useState("");
  const load = useCallback(() => {
    api<Storage>("/api/storage").then(setSt).catch(() => setSt(null));
  }, []);
  useEffect(load, [load]);
  const orphans = st ? st.orphans.chunks : 0;

  async function clean() {
    if (!st) return;
    if (
      !(await confirm({
        title: "Clean up storage?",
        body: `Delete ${st.orphans.chunks} orphaned knowledge chunks (from documents that no longer exist) and expired inbox items? This cannot be undone. Gallery images and videos are never deleted here.`,
        confirmLabel: "Delete",
        danger: true,
      }))
    )
      return;
    const r = await api<{ deleted: Record<string, number> }>("/api/storage", { method: "DELETE" }).catch(() => null);
    setStatus(r ? `Deleted ${Object.entries(r.deleted).map(([k, v]) => `${v} ${k}`).join(", ")}` : "Cleanup failed");
    load();
  }

  return (
    <SectionCard title="Storage" description="What JARVIS stores, and cleanup for media nothing refers to anymore.">
      {st && (
        <List>
          {st.tables.map((t) => (
            <ListRow key={t.table} className="justify-between">
              <code className="min-w-0 truncate font-mono">{t.table}</code>
              <span className="shrink-0 text-muted-foreground">
                {t.rows} rows · {fmtBytes(t.bytes)}
              </span>
            </ListRow>
          ))}
        </List>
      )}
      <Button variant="secondary" disabled={!orphans} onClick={() => void clean()} className="self-start">
        Clean up {orphans} orphaned chunk{orphans === 1 ? "" : "s"}
      </Button>
      <Status>{status}</Status>
    </SectionCard>
  );
}
