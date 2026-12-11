"use client";

import { useState } from "react";
import { btnGhost } from "../fields";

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
        <a href="/api/backup" download className={btnGhost}>
          Download backup
        </a>
        <label className="cursor-pointer rounded-full border border-border px-3 py-1.5 text-xs hover:bg-surface-hover">
          Restore from file…
          <input
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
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
        </label>
      </div>
      {message && <p className="text-xs text-muted">{message}</p>}
    </>
  );
}
