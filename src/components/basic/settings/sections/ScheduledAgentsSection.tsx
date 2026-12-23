"use client";

import type { ScheduledTaskShape } from "./api";
import { BrandBtn, Check, FieldArea, FieldInput, GhostBtn, InlineInput, Select, StackLabel } from "../fields";

type Props = {
  tasks: ScheduledTaskShape[];
  editingId: number | null;
  editCron: string;
  editPrompt: string;
  newName: string;
  newKind: "digest" | "monitor";
  newCron: string;
  newPrompt: string;
  message: string;
  onSetEditCron: (v: string) => void;
  onSetEditPrompt: (v: string) => void;
  onSetNewName: (v: string) => void;
  onSetNewKind: (v: "digest" | "monitor") => void;
  onSetNewCron: (v: string) => void;
  onSetNewPrompt: (v: string) => void;
  onToggleTask: (t: ScheduledTaskShape) => void;
  onPlayAudio: (t: ScheduledTaskShape) => void;
  onRunNow: (t: ScheduledTaskShape) => void;
  onToggleEdit: (t: ScheduledTaskShape) => void;
  onSaveEdit: (t: ScheduledTaskShape) => void;
  onCreate: () => void;
};

/** Cron-scheduled agents: list with enable/audio/run/edit, plus the create form. */
export function ScheduledAgentsSection(p: Props) {
  return (
    <>
      <h2 className="text-sm font-medium text-foreground">Scheduled agents</h2>
      <p className="text-xs text-muted">
        Run on a 5-field cron schedule (UTC) and post their report to chat history.
        “digest” composes a full briefing; “monitor” only reports changes against your memories.
      </p>
      {p.tasks.length === 0 && <p className="text-xs text-muted">No scheduled agents yet.</p>}
      <div className="space-y-3">
        {p.tasks.map((t) => (
          <div key={t.id} className="space-y-2 rounded-xl border border-border px-3 py-2.5">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <div className="truncate text-sm text-foreground">
                  {t.name} <span className="text-xs text-muted">· {t.kind}</span>
                </div>
                <div className="text-xs text-muted">
                  <span className="font-mono">{t.cron}</span> · last run{" "}
                  {t.lastRunAt ? new Date(t.lastRunAt).toLocaleString() : "never"}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Check label="on" className="gap-1 text-xs" checked={t.enabled} onChange={() => p.onToggleTask(t)} />
                {t.hasAudio && (
                  <GhostBtn onClick={() => p.onPlayAudio(t)}>▶ Audio</GhostBtn>
                )}
                <GhostBtn onClick={() => p.onRunNow(t)}>Run now</GhostBtn>
                <GhostBtn onClick={() => p.onToggleEdit(t)}>{p.editingId === t.id ? "Close" : "Edit"}</GhostBtn>
              </div>
            </div>
            {p.editingId === t.id && (
              <div className="space-y-2 border-t border-border pt-2">
                <StackLabel>
                  Cron (5 fields, UTC)
                  <FieldInput value={p.editCron} onChange={(e) => p.onSetEditCron(e.target.value)} className="font-mono" />
                </StackLabel>
                <StackLabel>
                  Extra instructions
                  <FieldArea value={p.editPrompt} onChange={(e) => p.onSetEditPrompt(e.target.value)} rows={2} />
                </StackLabel>
                <BrandBtn onClick={() => p.onSaveEdit(t)}>Save changes</BrandBtn>
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="space-y-2 border-t border-border pt-4">
        <div className="text-xs font-medium text-muted">New agent</div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <InlineInput value={p.newName} onChange={(e) => p.onSetNewName(e.target.value)} placeholder="Name (e.g. Evening digest)" />
          <Select value={p.newKind} onChange={(e) => p.onSetNewKind(e.target.value === "monitor" ? "monitor" : "digest")} className="w-auto min-w-[7rem]">
            <option value="digest">digest</option>
            <option value="monitor">monitor</option>
          </Select>
          <InlineInput value={p.newCron} onChange={(e) => p.onSetNewCron(e.target.value)} placeholder="0 13 * * *" className="font-mono sm:w-36" />
        </div>
        <FieldArea value={p.newPrompt} onChange={(e) => p.onSetNewPrompt(e.target.value)} rows={2} placeholder="Extra instructions (optional)" />
        <GhostBtn onClick={p.onCreate}>Create agent</GhostBtn>
      </div>
      {p.message && <p className="text-xs text-muted">{p.message}</p>}
    </>
  );
}
