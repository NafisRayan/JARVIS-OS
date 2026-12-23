"use client";

import { useState, type FormEvent } from "react";
import { Field, ListBody, SectionCard } from "@/components/shared/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { deleteInit, formatDate, jsonBody, notify, request, useAction, useList, useSubmitGuard, type Note } from "@/lib/data-api";
import { DataRow, DeleteButton, Meta } from "./rows";

export function NotesSection({ active }: { active: boolean }) {
  const { state, loading, reload, retry } = useList<Note>("/api/data/notes", "notes", active);
  const { busy, run } = useAction(reload);
  const guard = useSubmitGuard();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");

  /** Undo a delete by recreating the note (new id, same title/body/date moves). */
  const undoDelete = (n: Note) => async () => {
    const res = await request("/api/data/notes", jsonBody("POST", { title: n.title, body: n.body }));
    if (!res.ok) notify("error", "Failed to restore note");
    else await reload();
  };

  async function add(e: FormEvent) {
    e.preventDefault();
    // Synchronous guard: two same-tick submits must not double-POST (QA-15).
    await guard(async () => {
      if (!title.trim()) return;
      const res = await run(request("/api/data/notes", jsonBody("POST", { title, body })), "Note added", "Failed to add note");
      if (res.ok) {
        setTitle("");
        setBody("");
      }
    });
  }

  return (
    <SectionCard title="Notes">
      <ListBody state={state} loading={loading} retry={retry} noun="notes" empty="No notes yet.">
        {(notes) =>
          notes.map((n) => (
            <DataRow
              key={n.id}
              action={
                <DeleteButton
                  label={`Delete note: ${n.title}`}
                  disabled={busy}
                  onClick={() =>
                    void run(
                      request(`/api/data/notes?id=${n.id}`, deleteInit),
                      "Note deleted",
                      "Failed to delete note",
                      false,
                      undoDelete(n),
                    )
                  }
                />
              }
            >
              <p className="font-medium break-words">{n.title}</p>
              {n.body && <p className="break-words whitespace-pre-wrap text-muted-foreground">{n.body}</p>}
              <Meta>{formatDate(n.createdAt)}</Meta>
            </DataRow>
          ))
        }
      </ListBody>

      <form onSubmit={(e) => void add(e)} className="grid gap-4">
        <Field label="Title">
          {(id) => <Input id={id} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Note title…" />}
        </Field>
        <Field label="Body (optional)">
          {(id) => <Textarea id={id} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Write something…" rows={3} />}
        </Field>
        <Button type="submit" disabled={busy || !title.trim()} className="justify-self-start">
          Add note
        </Button>
      </form>
    </SectionCard>
  );
}
