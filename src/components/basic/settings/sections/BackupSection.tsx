"use client";

import { useState } from "react";
import { FilePick } from "@/components/chat/parity/ui";
import { btnGhost, GhostBtn } from "../fields";

type RestoreResult = { restored?: Record<string, number> } | { error?: string } | null;

/** JSON backup download + restore. Self-contained (os BackupSection parity):
 * owns its status message and the restore POST. */
export function BackupSection() {
  const [message, setMessage] = useState("");

  return (
    <>
      <h2 className="pt-2 text-sm font-medium text-foreground">Backup &amp; restore</h2>
      <p className="text-xs text-muted">
        Download your todos, notes, memories, events and display settings as JSON. Restoring
        replaces the current data — secrets (API keys, tokens) are never included.
      </p>
      <div className="flex flex-wrap gap-2">
        <GhostBtn asChild>
          <a href="/api/backup" download>
            Download backup
          </a>
        </GhostBtn>
        <FilePick
          label="Restore from file…"
          accept=".json,application/json"
          className={btnGhost}
          onFiles={(files) => {
              const file = files[0];
              if (!file) return;
              void (async () => {
                setMessage("Restoring…");
                try {
                  const text = await file.text();
                  const res = await fetch("/api/backup", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: text,
                  });
                  const body = (await res.json().catch(() => null)) as RestoreResult;
                  if (res.ok && body && "restored" in body && body.restored) {
                    const r = body.restored;
                    setMessage(
                      `Restored: ${r.todos ?? 0} todos, ${r.notes ?? 0} notes, ${r.memories ?? 0} memories, ${r.events ?? 0} events`,
                    );
                    setTimeout(() => window.location.reload(), 1200);
                  } else if (body && "error" in body) {
                    setMessage(body.error ?? "Restore failed");
                  } else {
                    setMessage("Restore failed");
                  }
                } catch {
                  setMessage("Restore failed");
                }
              })();
            }}
        />
      </div>
      {message && <p className="text-xs text-muted">{message}</p>}
    </>
  );
}
