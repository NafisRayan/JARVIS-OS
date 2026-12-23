"use client";

import { useState, type FormEvent } from "react";
import { Trash2 } from "lucide-react";
import { BareLabel } from "../BareLabel";
import { Card, Field, TextInput } from "../settings/fields";
import { deleteInit, formatDate, jsonBody, request, useAction, useSubmitGuard, useList, type CalendarEvent } from "@/lib/data-api";
import { Description, FlashLine, IconButton, ListBody, Meta, PrimaryButton, formClass, rowClass } from "./ui";

export function EventsSection({ active }: { active: boolean }) {
  const { state, loading, reload, retry } = useList<CalendarEvent>("/api/data/events", "events", active);
  const { busy, flash, setFlash, run } = useAction(reload);
  const guard = useSubmitGuard();
  const [title, setTitle] = useState("");
  const [start, setStart] = useState("");

  /** Undo a delete by recreating the event (same title/time/notes). */
  const undoDelete = (ev: CalendarEvent) => () => {
    void (async () => {
      const res = await request("/api/data/events", jsonBody("POST", { title: ev.title, startAt: ev.startAt, notes: ev.notes }));
      if (!res.ok) setFlash({ tone: "error", text: "Failed to restore event" });
      else await reload();
    })();
  };

  async function add(e: FormEvent) {
    e.preventDefault();
    // Synchronous guard: two same-tick submits must not double-POST (QA-15).
    await guard(async () => {
      const startDate = new Date(start);
      if (!title.trim() || !start || Number.isNaN(startDate.getTime())) {
        setFlash({ tone: "error", text: "Pick an event title and time" });
        return;
      }
      const res = await run(
        request("/api/data/events", jsonBody("POST", { title, startAt: startDate.toISOString() })),
        "Event added",
        "Failed to add event",
      );
      if (res.ok) {
        setTitle("");
        setStart("");
      }
      });
  }

  return (
    <Card title="Events">
      <Description>Your calendar events (Google Calendar events appear via chat, not here).</Description>
      <ListBody state={state} loading={loading} retry={retry} noun="events" empty="No events yet.">
        {(events) =>
          events.map((ev) => (
            <li key={ev.id} className={rowClass}>
              <div className="min-w-0 flex-1 py-2">
                <p className="text-[15px] break-words">{ev.title}</p>
                {ev.notes && <p className="mt-1 text-sm break-words whitespace-pre-wrap text-os-soft">{ev.notes}</p>}
                <Meta>{formatDate(ev.startAt).toUpperCase()}</Meta>
              </div>
              <IconButton
                label={`Delete event: ${ev.title}`}
                disabled={busy}
                onClick={() =>
                  void run(
                    request(`/api/data/events?id=${ev.id}`, deleteInit),
                    "Event removed",
                    "Failed to remove event",
                    false,
                    undoDelete(ev),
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
        <Field label="TITLE">
          <TextInput value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Event title…" />
        </Field>
        <div className="mt-[22px] flex flex-col gap-2 sm:flex-row sm:items-end">
          <BareLabel className="block min-w-0 flex-1">
            <span className="mb-2 block font-os-mono text-[11px] tracking-[0.05em] text-os-soft">STARTS</span>
            <TextInput type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} className="[color-scheme:dark]" />
          </BareLabel>
          <PrimaryButton type="submit" disabled={busy} className="min-h-12 sm:min-h-[50px]">
            ADD EVENT
          </PrimaryButton>
        </div>
      </form>
      <FlashLine flash={flash} />
    </Card>
  );
}
