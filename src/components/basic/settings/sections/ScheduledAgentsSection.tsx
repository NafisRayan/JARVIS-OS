"use client";

import type { ScheduledTaskShape } from "./api";
import { btnBrand, btnGhost, labelCls } from "../fields";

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
                <label className="flex items-center gap-1 text-xs text-foreground">
                  <input type="checkbox" checked={t.enabled} onChange={() => p.onToggleTask(t)} />
                  on
                </label>
                {t.hasAudio && (
                  <button onClick={() => p.onPlayAudio(t)} className={btnGhost}>
                    ▶ Audio
                  </button>
                )}
                <button onClick={() => p.onRunNow(t)} className={btnGhost}>
                  Run now
                </button>
                <button onClick={() => p.onToggleEdit(t)} className={btnGhost}>
                  {p.editingId === t.id ? "Close" : "Edit"}
                </button>
              </div>
            </div>
            {p.editingId === t.id && (
              <div className="space-y-2 border-t border-border pt-2">
                <label className={labelCls}>
                  Cron (5 fields, UTC)
                  <input value={p.editCron} onChange={(e) => p.onSetEditCron(e.target.value)} className="mt-1 w-full rounded-xl border border-border bg-input px-3 py-2 font-mono text-base outline-none focus:border-foreground md:text-sm" />
                </label>
                <label className={labelCls}>
                  Extra instructions
                  <textarea value={p.editPrompt} onChange={(e) => p.onSetEditPrompt(e.target.value)} rows={2} className="w-full rounded-xl border border-border bg-input px-3 py-2 text-base outline-none focus:border-foreground md:text-sm" />
                </label>
                <button onClick={() => p.onSaveEdit(t)} className={btnBrand}>
                  Save changes
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="space-y-2 border-t border-border pt-4">
        <div className="text-xs font-medium text-muted">New agent</div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input value={p.newName} onChange={(e) => p.onSetNewName(e.target.value)} placeholder="Name (e.g. Evening digest)" className="w-full min-w-0 flex-1 rounded-xl border border-border bg-input px-3 py-2 text-base outline-none focus:border-foreground md:text-sm" />
          <select value={p.newKind} onChange={(e) => p.onSetNewKind(e.target.value === "monitor" ? "monitor" : "digest")} className="rounded-xl border border-border bg-input px-3 py-2 text-base outline-none focus:border-foreground md:text-sm">
            <option value="digest">digest</option>
            <option value="monitor">monitor</option>
          </select>
          <input value={p.newCron} onChange={(e) => p.onSetNewCron(e.target.value)} placeholder="0 13 * * *" className="w-full min-w-0 flex-1 rounded-xl border border-border bg-input px-3 py-2 font-mono text-base outline-none focus:border-foreground sm:w-36 md:text-sm" />
        </div>
        <textarea value={p.newPrompt} onChange={(e) => p.onSetNewPrompt(e.target.value)} rows={2} placeholder="Extra instructions (optional)" className="w-full rounded-xl border border-border bg-input px-3 py-2 text-base outline-none focus:border-foreground md:text-sm" />
        <button onClick={p.onCreate} className={btnGhost}>
          Create agent
        </button>
      </div>
      {p.message && <p className="text-xs text-muted">{p.message}</p>}
    </>
  );
}
