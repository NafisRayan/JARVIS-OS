"use client";

import { useState } from "react";
import { Download, Upload } from "lucide-react";
import { useConfirm } from "@/components/chat/parity/ui";
import { BareLabel } from "../../BareLabel";
import { Card, Hint, Status } from "../fields";
import { JSON_HEADERS, readJson } from "./api";
import { Input } from "@/components/ui/input";

type RestoreBody = { restored?: Record<string, number>; error?: string };

const pill =
  "inline-flex min-h-10 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-os-hairline px-4 font-os-mono text-[11px] tracking-[0.06em] text-os-soft transition-colors duration-250 ease-os hover:border-os-bright hover:text-os-bright";

/** Export / import user data as JSON (secrets never included). */
export function BackupSection() {
  const confirm = useConfirm();
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  async function restore(file: File) {
    if (
      !(await confirm({
        title: "Restore backup?",
        body: `“${file.name}” replaces your current todos, notes, memories and events.`,
        confirmLabel: "Restore",
        danger: true,
      }))
    )
      return;
    setBusy(true);
    setStatus("Restoring…");
    try {
      const res = await fetch("/api/backup", { method: "POST", headers: JSON_HEADERS, body: await file.text() });
      const body = await readJson<RestoreBody>(res);
      if (res.ok && body?.restored) {
        const r = body.restored;
        setStatus(
          `Restored: ${r.todos ?? 0} todos, ${r.notes ?? 0} notes, ${r.memories ?? 0} memories, ${r.events ?? 0} events — reloading…`,
        );
        setTimeout(() => window.location.reload(), 1200);
        return;
      }
      setStatus(body?.error ?? `Restore failed (${res.status})`);
    } catch {
      setStatus("Restore failed");
    }
    setBusy(false);
  }

  return (
    <Card title="Backup & restore">
      <Hint>
        Download your todos, notes, memories, events, generated images and display settings as JSON. Restoring
        replaces the current data — secrets (API keys, tokens) are never included, and videos/audio aren&apos;t either
        (regenerate them; they exceed serverless upload limits).
      </Hint>
      <div className="mt-5 flex flex-wrap gap-2">
        <a href="/api/backup" download className={pill}>
          <Download aria-hidden className="size-3.5" /> DOWNLOAD BACKUP
        </a>
        <BareLabel className={`${pill} has-[:disabled]:pointer-events-none has-[:disabled]:opacity-40 has-[:focus-visible]:border-os-bright`}>
          <Upload aria-hidden className="size-3.5" /> {busy ? "RESTORING…" : "RESTORE FROM FILE…"}
          <Input
            variant="bare"
            type="file"
            accept=".json,application/json"
            className="sr-only"
            disabled={busy}
            onChange={(e) => {
              const file = e.currentTarget.files?.[0];
              // Reset only after the restore finishes: resetting first
              // invalidates the File handle in some Chromium builds
              // (see DocumentsSection).
              if (file) void restore(file).finally(() => { e.currentTarget.value = ""; });
              else e.currentTarget.value = "";
            }}
          />
        </BareLabel>
      </div>
      <Status>{status}</Status>
    </Card>
  );
}
