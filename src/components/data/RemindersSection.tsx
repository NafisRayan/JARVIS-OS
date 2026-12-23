"use client";

import { useState, type FormEvent } from "react";
import { Field, ListBody, SectionCard } from "@/components/shared/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/cn";
import { deleteInit, formatDate, jsonBody, notify, request, useAction, useList, useSubmitGuard, type Reminder } from "@/lib/data-api";
import { DataRow, DeleteButton, Meta } from "./rows";

export function RemindersSection({ active }: { active: boolean }) {
  const { state, loading, reload, retry } = useList<Reminder>("/api/data/reminders", "reminders", active);
  const { busy, run } = useAction(reload);
  const guard = useSubmitGuard();
  const [text, setText] = useState("");
  const [due, setDue] = useState("");

  /** Undo a delete by re-setting the reminder (same text + due time). */
  const undoDelete = (r: Reminder) => async () => {
    const res = await request("/api/data/reminders", jsonBody("POST", { text: r.text, dueAt: r.dueAt }));
    if (!res.ok) notify("error", "Failed to restore reminder");
    else await reload();
  };

  async function add(e: FormEvent) {
    e.preventDefault();
    // Synchronous guard: two same-tick submits must not double-POST (QA-15).
    await guard(async () => {
      const dueDate = new Date(due);
      if (!text.trim() || !due || Number.isNaN(dueDate.getTime())) {
        notify("error", "Pick a reminder text and time");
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
    <SectionCard
      title="Reminders"
      description={
        <>
          One-shot reminders — JARVIS pushes a notification and posts here when due (a per-minute scheduler is needed for
          precision; Vercel&apos;s free cron checks daily). You can also say &quot;remind me at 5pm to…&quot; in chat.
        </>
      }
    >
      <ListBody state={state} loading={loading} retry={retry} noun="reminders" empty="No reminders set.">
        {(reminders) =>
          reminders.map((r) => (
            <DataRow
              key={r.id}
              action={
                <DeleteButton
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
                />
              }
            >
              <p className={cn("break-words", r.fired && "text-muted-foreground line-through")}>{r.text}</p>
              <Meta>
                Due {formatDate(r.dueAt)}
                {r.fired ? " · fired" : ""}
              </Meta>
            </DataRow>
          ))
        }
      </ListBody>

      <form onSubmit={(e) => void add(e)} className="grid gap-4">
        <Field label="Remind me to">
          {(id) => <Input id={id} value={text} onChange={(e) => setText(e.target.value)} placeholder="Call the dentist…" />}
        </Field>
        <Field label="When">
          {(id) => <Input id={id} type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} />}
        </Field>
        <Button type="submit" disabled={busy} className="justify-self-start">
          Set reminder
        </Button>
      </form>
    </SectionCard>
  );
}
