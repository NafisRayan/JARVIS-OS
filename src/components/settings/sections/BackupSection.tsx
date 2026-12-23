"use client";

import { useState } from "react";
import { Download, Upload } from "lucide-react";
import { useConfirm } from "@/components/shared/confirm";
import { FilePick } from "@/components/shared/file-pick";
import { SectionCard, Status } from "@/components/shared/kit";
import { Button } from "@/components/ui/button";
import { JSON_HEADERS, readJson } from "../api";

type RestoreBody = { restored?: Record<string, number>; error?: string };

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
    <SectionCard
      title="Backup & restore"
      description="Download your todos, notes, memories, events, generated images and display settings as JSON. Restoring replaces the current data — secrets (API keys, tokens) are never included, and videos/audio aren't either (regenerate them; they exceed serverless upload limits)."
    >
      <div className="flex flex-wrap gap-2">
        <Button asChild>
          <a href="/api/backup" download>
            <Download aria-hidden /> Download backup
          </a>
        </Button>
        <FilePick accept=".json,application/json" disabled={busy} onFiles={(files) => void restore(files[0])}>
          <Upload aria-hidden /> {busy ? "Restoring…" : "Restore from file…"}
        </FilePick>
      </div>
      <Status>{status}</Status>
    </SectionCard>
  );
}
