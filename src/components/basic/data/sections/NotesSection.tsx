"use client";

import { useState, type FormEvent } from "react";
import { Trash2 } from "lucide-react";
import { Field, TextArea, TextInput } from "../../settings/fields";
import { deleteInit, formatDate, jsonBody, request, useAction, useSubmitGuard, useList, type Note } from "@/lib/data-api";
import { FlashLine, IconButton, ListBody, Meta, PrimaryButton, formClass, rowClass } from "../ui";

export function NotesSection({ active }: { active: boolean }) {
  const { state, loading, reload, retry } = useList<Note>("/api/data/notes", "notes", active);
  const { busy, flash, setFlash, run } = useAction(reload);
  const guard = useSubmitGuard();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");

  /** Undo a delete by recreating the note (new id, same title/body/date moves). */
  const undoDelete = (n: Note) => () => {
    void (async () => {
      const res = await request("/api/data/notes", jsonBody("POST", { title: n.title, body: n.body }));
      if (!res.ok) setFlash({ tone: "error", text: "Failed to restore note" });
      else await reload();
    })();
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
    <>
      <h2 className="text-sm font-medium text-foreground">Notes</h2>
      <ListBody state={state} loading={loading} retry={retry} noun="notes" empty="No notes yet.">
        {(notes) =>
          notes.map((n) => (
            <li key={n.id} className={rowClass}>
              <div className="min-w-0 flex-1 py-2">
                <p className="text-sm font-medium break-words text-foreground">{n.title}</p>
                {n.body && <p className="mt-1 text-sm leading-relaxed break-words whitespace-pre-wrap text-foreground/90">{n.body}</p>}
                <Meta>{formatDate(n.createdAt)}</Meta>
              </div>
              <IconButton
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
              >
                <Trash2 aria-hidden className="size-4" />
              </IconButton>
            </li>
          ))
        }
      </ListBody>

      <form onSubmit={(e) => void add(e)} className={formClass}>
        <Field label="Title">
          <TextInput value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Note title…" />
        </Field>
        <Field label="Body (optional)">
          <TextArea value={body} onChange={(e) => setBody(e.target.value)} placeholder="Write something…" rows={3} />
        </Field>
        <PrimaryButton type="submit" disabled={busy || !title.trim()} className="mt-4">
          Add note
        </PrimaryButton>
      </form>
      <FlashLine flash={flash} />
    </>
  );
}
