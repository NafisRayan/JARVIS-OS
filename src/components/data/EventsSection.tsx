"use client";

import { useState, type FormEvent } from "react";
import { Field, ListBody, SectionCard } from "@/components/shared/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { deleteInit, formatDate, jsonBody, notify, request, useAction, useList, useSubmitGuard, type CalendarEvent } from "@/lib/data-api";
import { DataRow, DeleteButton, Meta } from "./rows";

export function EventsSection({ active }: { active: boolean }) {
  const { state, loading, reload, retry } = useList<CalendarEvent>("/api/data/events", "events", active);
  const { busy, run } = useAction(reload);
  const guard = useSubmitGuard();
  const [title, setTitle] = useState("");
  const [start, setStart] = useState("");

  /** Undo a delete by recreating the event (same title/time/notes). */
  const undoDelete = (ev: CalendarEvent) => async () => {
    const res = await request("/api/data/events", jsonBody("POST", { title: ev.title, startAt: ev.startAt, notes: ev.notes }));
    if (!res.ok) notify("error", "Failed to restore event");
    else await reload();
  };

  async function add(e: FormEvent) {
    e.preventDefault();
    // Synchronous guard: two same-tick submits must not double-POST (QA-15).
    await guard(async () => {
      const startDate = new Date(start);
      if (!title.trim() || !start || Number.isNaN(startDate.getTime())) {
        notify("error", "Pick an event title and time");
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
    <SectionCard title="Events" description="Your calendar events (Google Calendar events appear via chat, not here).">
      <ListBody state={state} loading={loading} retry={retry} noun="events" empty="No events yet.">
        {(events) =>
          events.map((ev) => (
            <DataRow
              key={ev.id}
              action={
                <DeleteButton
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
                />
              }
            >
              <p className="break-words">{ev.title}</p>
              {ev.notes && <p className="break-words whitespace-pre-wrap text-muted-foreground">{ev.notes}</p>}
              <Meta>{formatDate(ev.startAt)}</Meta>
            </DataRow>
          ))
        }
      </ListBody>

      <form onSubmit={(e) => void add(e)} className="grid gap-4">
        <Field label="Title">
          {(id) => <Input id={id} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Event title…" />}
        </Field>
        <Field label="Starts">
          {(id) => <Input id={id} type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} />}
        </Field>
        <Button type="submit" disabled={busy} className="justify-self-start">
          Add event
        </Button>
      </form>
    </SectionCard>
  );
}
