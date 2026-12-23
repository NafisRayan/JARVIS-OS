"use client";

import { useState, type FormEvent } from "react";
import { Trash2 } from "lucide-react";
import { cn } from "@/lib/cn";
import { Field, FieldLabel, TextInput } from "../../settings/fields";
import { deleteInit, formatDate, jsonBody, request, useAction, useSubmitGuard, useList, type Reminder } from "@/lib/data-api";
import { Description, FlashLine, IconButton, ListBody, Meta, PrimaryButton, formClass, rowClass } from "../ui";

export function RemindersSection({ active }: { active: boolean }) {
  const { state, loading, reload, retry } = useList<Reminder>("/api/data/reminders", "reminders", active);
  const { busy, flash, setFlash, run } = useAction(reload);
  const guard = useSubmitGuard();
  const [text, setText] = useState("");
  const [due, setDue] = useState("");

  /** Undo a delete by re-setting the reminder (same text + due time). */
  const undoDelete = (r: Reminder) => () => {
    void (async () => {
      const res = await request("/api/data/reminders", jsonBody("POST", { text: r.text, dueAt: r.dueAt }));
      if (!res.ok) setFlash({ tone: "error", text: "Failed to restore reminder" });
      else await reload();
    })();
  };

  async function add(e: FormEvent) {
    e.preventDefault();
    // Synchronous guard: two same-tick submits must not double-POST (QA-15).
    await guard(async () => {
      const dueDate = new Date(due);
      if (!text.trim() || !due || Number.isNaN(dueDate.getTime())) {
        setFlash({ tone: "error", text: "Pick a reminder text and time" });
        return;
      }
      const res = await run(
        request("/api/data/reminders", jsonBody("POST", { text, dueAt: dueDate.toISOString() })),
        "Reminder set",
        "Failed to set reminder",
      );
      if (res.ok) {
        setText("");
        setDue("");
      }
    });
  }

  return (
    <>
      <h2 className="text-sm font-medium text-foreground">Reminders</h2>
      <Description>
        One-shot reminders — JARVIS pushes a notification and posts here when due (a per-minute scheduler is needed for
        precision; Vercel&apos;s free cron checks daily). You can also say &quot;remind me at 5pm to…&quot; in chat.
      </Description>
      <ListBody state={state} loading={loading} retry={retry} noun="reminders" empty="No reminders set.">
        {(reminders) =>
          reminders.map((r) => (
            <li key={r.id} className={rowClass}>
              <div className="min-w-0 flex-1 py-2">
                <p className={cn("text-sm break-words", r.fired ? "text-muted line-through" : "text-foreground")}>{r.text}</p>
                <Meta>
                  Due {formatDate(r.dueAt)}
                  {r.fired ? " · fired" : ""}
                </Meta>
              </div>
              <IconButton
                label={`Delete reminder: ${r.text}`}
                disabled={busy}
                onClick={() =>
                  void run(
                    request(`/api/data/reminders?id=${r.id}`, deleteInit),
                    "Reminder removed",
                    "Failed to remove reminder",
                    false,
                    undoDelete(r),
                  )
                }
              >
                <Trash2 aria-hidden className="size-4" />
              </IconButton>
            </li>
          ))
        }
      </ListBody>

      <form onSubmit={(e) => void add(e)} className={formClass}>
        <Field label="Remind me to">
          <TextInput value={text} onChange={(e) => setText(e.target.value)} placeholder="Call the dentist…" />
        </Field>
        <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-end">
          <FieldLabel className="block min-w-0 flex-1">
            <span className="mb-1 block text-xs text-muted">When</span>
            <TextInput type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} className="[color-scheme:dark]" />
          </FieldLabel>
          <PrimaryButton type="submit" disabled={busy} className="min-h-10 sm:min-h-11">
            Set reminder
          </PrimaryButton>
        </div>
      </form>
      <FlashLine flash={flash} />
    </>
  );
}
