"use client";

import { useState, type FormEvent } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";
import { TextInput } from "../../settings/fields";
import { deleteInit, formatDate, jsonBody, request, useAction, useSubmitGuard, useList, type Memory } from "@/lib/data-api";
import { Description, FlashLine, IconButton, ListBody, PrimaryButton, Tag, formClass, rowClass } from "../ui";

export function MemoriesSection({ active }: { active: boolean }) {
  const { state, loading, reload, retry } = useList<Memory>("/api/data/memories", "memories", active);
  const { busy, flash, setFlash, run } = useAction(reload);
  const guard = useSubmitGuard();
  const [content, setContent] = useState("");

  /** Undo a forget by re-saving the fact (source becomes "user" — see route). */
  const undoDelete = (m: Memory) => () => {
    void (async () => {
      const res = await request("/api/data/memories", jsonBody("POST", { content: m.content }));
      if (!res.ok) setFlash({ tone: "error", text: "Failed to restore memory" });
      else await reload();
    })();
  };

  async function add(e: FormEvent) {
    e.preventDefault();
    // Synchronous guard: two same-tick submits must not double-POST (QA-15).
    await guard(async () => {
      const value = content.trim();
      if (!value) return;
      const res = await run(
        request("/api/data/memories", jsonBody("POST", { content: value })),
        "Memory saved",
        "Failed to save memory",
      );
      if (res.ok) setContent("");
      });
  }

  return (
    <>
      <h2 className="text-sm font-medium text-foreground">JARVIS&apos;s memory</h2>
      <Description>
        Facts JARVIS remembers about you across conversations. Forgotten memories stop influencing replies immediately.
      </Description>
      <ListBody
        state={state}
        loading={loading}
        retry={retry}
        noun="memories"
        empty="No memories yet — tell JARVIS something about yourself, or add one below."
      >
        {(memories) =>
          memories.map((m) => (
            <li key={m.id} className={rowClass}>
              <div className="min-w-0 flex-1 py-2">
                <p className="text-sm break-words text-foreground">{m.content}</p>
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  <Tag>{m.source === "user" ? "Added by you" : "Learned by JARVIS"}</Tag>
                  <span className="text-xs text-muted">{formatDate(m.createdAt)}</span>
                </div>
              </div>
              <IconButton
                label={`Forget memory: ${m.content}`}
                disabled={busy}
                onClick={() =>
                  void run(
                    request(`/api/data/memories?id=${m.id}`, deleteInit),
                    "Memory forgotten",
                    "Failed to delete memory",
                    false,
                    undoDelete(m),
                  )
                }
              >
                <X aria-hidden className="size-4" />
              </IconButton>
            </li>
          ))
        }
      </ListBody>

      <form onSubmit={(e) => void add(e)} className={cn(formClass, "flex gap-2")}>
        <TextInput
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder="Teach JARVIS a fact about you…"
          aria-label="New memory"
          className="min-w-0 flex-1"
        />
        <PrimaryButton type="submit" disabled={busy || !content.trim()}>
          Remember
        </PrimaryButton>
      </form>
      <FlashLine flash={flash} />
    </>
  );
}
