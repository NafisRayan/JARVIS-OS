"use client";

import { useState, type FormEvent } from "react";
import { Trash2 } from "lucide-react";
import { cn } from "@/lib/cn";
import { BareLabel } from "../BareLabel";
import { Card, TextInput } from "../settings/fields";
import { deleteInit, jsonBody, request, useAction, useSubmitGuard, useList, type Todo } from "@/lib/data-api";
import { FlashLine, IconButton, ListBody, PrimaryButton, formClass, rowClass } from "./ui";
import { Input } from "@/components/ui/input";

export function TodosSection({ active }: { active: boolean }) {
  const { state, loading, reload, retry } = useList<Todo>("/api/data/todos", "todos", active);
  const { busy, flash, setFlash, run } = useAction(reload);
  const guard = useSubmitGuard();
  const [text, setText] = useState("");

  /** Undo a delete by recreating the item (new id, same content + done state). */
  const undoDelete = (t: Todo) => () => {
    void (async () => {
      const res = await request<{ id: number }>("/api/data/todos", jsonBody("POST", { text: t.text }));
      if (!res.ok) {
        setFlash({ tone: "error", text: "Failed to restore to-do" });
        return;
      }
      if (t.done) await request("/api/data/todos", jsonBody("PATCH", { id: res.data.id, done: true }));
      await reload();
    })();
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
    <Card title="To-dos">
      <ListBody state={state} loading={loading} retry={retry} noun="to-dos" empty="No to-dos yet — add one below or ask JARVIS in chat.">
        {(todos) =>
          todos.map((t) => (
            <li key={t.id} className={rowClass}>
              <BareLabel className="flex min-h-10 min-w-0 flex-1 cursor-pointer items-center gap-3">
                <Input
                  variant="bare"
                  type="checkbox"
                  checked={t.done}
                  disabled={busy}
                  onChange={() =>
                    void run(
                      request("/api/data/todos", jsonBody("PATCH", { id: t.id, done: !t.done })),
                      "To-do updated",
                      "Failed to update to-do",
                      true,
                    )
                  }
                  className="size-[18px] shrink-0 accent-white"
                />
                <span className={cn("min-w-0 text-[15px] break-words", t.done && "text-os-grey line-through")}>{t.text}</span>
              </BareLabel>
              <IconButton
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
              >
                <Trash2 aria-hidden className="size-4" />
              </IconButton>
            </li>
          ))
        }
      </ListBody>

      <form onSubmit={(e) => void add(e)} className={cn(formClass, "flex gap-2")}>
        <TextInput
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="New to-do…"
          aria-label="New to-do"
          className="min-w-0 flex-1"
        />
        <PrimaryButton type="submit" disabled={busy || !text.trim()}>
          ADD
        </PrimaryButton>
      </form>
      <FlashLine flash={flash} />
    </Card>
  );
}
