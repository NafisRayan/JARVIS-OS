"use client";

import { useState, type FormEvent } from "react";
import { Trash2 } from "lucide-react";
import { cn } from "@/lib/cn";
import { BareLabel } from "../BareLabel";
import { Card, Field, TextInput } from "../settings/fields";
import { deleteInit, formatDate, jsonBody, request, useAction, useSubmitGuard, useList, type Reminder } from "@/lib/data-api";
import { Description, FlashLine, IconButton, ListBody, Meta, PrimaryButton, formClass, rowClass } from "./ui";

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
    <Card title="Reminders">
      <Description>
        One-shot reminders — JARVIS pushes a notification and posts here when due (a per-minute scheduler is needed for
        precision; Vercel&apos;s free cron checks daily). You can also say &quot;remind me at 5pm to…&quot; in chat.
      </Description>
      <ListBody state={state} loading={loading} retry={retry} noun="reminders" empty="No reminders set.">
        {(reminders) =>
          reminders.map((r) => (
            <li key={r.id} className={rowClass}>
              <div className="min-w-0 flex-1 py-2">
                <p className={cn("text-[15px] break-words", r.fired && "text-os-grey line-through")}>{r.text}</p>
                <Meta>
                  DUE {formatDate(r.dueAt).toUpperCase()}
                  {r.fired ? " · FIRED" : ""}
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
        <Field label="REMIND ME TO">
          <TextInput value={text} onChange={(e) => setText(e.target.value)} placeholder="Call the dentist…" />
        </Field>
        <div className="mt-[22px] flex flex-col gap-2 sm:flex-row sm:items-end">
          <BareLabel className="block min-w-0 flex-1">
            <span className="mb-2 block font-os-mono text-[11px] tracking-[0.05em] text-os-soft">WHEN</span>
            <TextInput type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} className="[color-scheme:dark]" />
          </BareLabel>
          <PrimaryButton type="submit" disabled={busy} className="min-h-12 sm:min-h-[50px]">
            SET REMINDER
          </PrimaryButton>
        </div>
      </form>
      <FlashLine flash={flash} />
    </Card>
  );
}
