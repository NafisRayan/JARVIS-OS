"use client";

import { useState, type FormEvent } from "react";
import { CheckField, ListBody, SectionCard } from "@/components/shared/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/cn";
import { deleteInit, jsonBody, notify, request, useAction, useList, useSubmitGuard, type Todo } from "@/lib/data-api";
import { DataRow, DeleteButton } from "./rows";

export function TodosSection({ active }: { active: boolean }) {
  const { state, loading, reload, retry } = useList<Todo>("/api/data/todos", "todos", active);
  const { busy, run } = useAction(reload);
  const guard = useSubmitGuard();
  const [text, setText] = useState("");

  /** Undo a delete by recreating the item (new id, same content + done state). */
  const undoDelete = (t: Todo) => async () => {
    const res = await request<{ id: number }>("/api/data/todos", jsonBody("POST", { text: t.text }));
    if (!res.ok) {
      notify("error", "Failed to restore to-do");
      return;
    }
    if (t.done) await request("/api/data/todos", jsonBody("PATCH", { id: res.data.id, done: true }));
    await reload();
  };

  async function add(e: FormEvent) {
    e.preventDefault();
    // Synchronous guard: two same-tick submits must not double-POST (QA-15).
    await guard(async () => {
      const value = text.trim();
      if (!value) return;
      const res = await run(request("/api/data/todos", jsonBody("POST", { text: value })), "To-do added", "Failed to add to-do");
      if (res.ok) setText("");
    });
  }

  return (
    <SectionCard title="To-dos">
      <ListBody state={state} loading={loading} retry={retry} noun="to-dos" empty="No to-dos yet — add one below or ask JARVIS in chat.">
        {(todos) =>
          todos.map((t) => (
            <DataRow
              key={t.id}
              action={
                <DeleteButton
                  label={`Delete to-do: ${t.text}`}
                  disabled={busy}
                  onClick={() =>
                    void run(
                      request(`/api/data/todos?id=${t.id}`, deleteInit),
                      "To-do deleted",
                      "Failed to delete to-do",
                      false,
                      undoDelete(t),
                    )
                  }
                />
              }
            >
              <CheckField
                label={<span className={cn("min-w-0 break-words", t.done && "text-muted-foreground line-through")}>{t.text}</span>}
                checked={t.done}
                disabled={busy}
                onCheckedChange={() =>
                  void run(
                    request("/api/data/todos", jsonBody("PATCH", { id: t.id, done: !t.done })),
                    "To-do updated",
                    "Failed to update to-do",
                    true,
                  )
                }
              />
            </DataRow>
          ))
        }
      </ListBody>

      <form onSubmit={(e) => void add(e)} className="flex gap-2">
        <Input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="New to-do…"
          aria-label="New to-do"
          className="min-w-0 flex-1"
        />
        <Button type="submit" disabled={busy || !text.trim()}>
          Add
        </Button>
      </form>
    </SectionCard>
  );
}
