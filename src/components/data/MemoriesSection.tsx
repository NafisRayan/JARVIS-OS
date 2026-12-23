"use client";

import { useState, type FormEvent } from "react";
import { X } from "lucide-react";
import { ListBody, SectionCard } from "@/components/shared/kit";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { deleteInit, formatDate, jsonBody, notify, request, useAction, useList, useSubmitGuard, type Memory } from "@/lib/data-api";
import { DataRow, DeleteButton, Meta } from "./rows";

export function MemoriesSection({ active }: { active: boolean }) {
  const { state, loading, reload, retry } = useList<Memory>("/api/data/memories", "memories", active);
  const { busy, run } = useAction(reload);
  const guard = useSubmitGuard();
  const [content, setContent] = useState("");

  /** Undo a forget by re-saving the fact (source becomes "user" — see route). */
  const undoDelete = (m: Memory) => async () => {
    const res = await request("/api/data/memories", jsonBody("POST", { content: m.content }));
    if (!res.ok) notify("error", "Failed to restore memory");
    else await reload();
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
    <SectionCard
      title="JARVIS's memory"
      description="Facts JARVIS remembers about you across conversations. Forgotten memories stop influencing replies immediately."
    >
      <ListBody
        state={state}
        loading={loading}
        retry={retry}
        noun="memories"
        empty="No memories yet — tell JARVIS something about yourself, or add one below."
      >
        {(memories) =>
          memories.map((m) => (
            <DataRow
              key={m.id}
              action={
                <DeleteButton
                  label={`Forget memory: ${m.content}`}
                  tip="Forget"
                  icon={<X aria-hidden />}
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
                />
              }
            >
              <p className="break-words">{m.content}</p>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="secondary">{m.source === "user" ? "Added by you" : "Learned by JARVIS"}</Badge>
                <Meta>{formatDate(m.createdAt)}</Meta>
              </div>
            </DataRow>
          ))
        }
      </ListBody>

      <form onSubmit={(e) => void add(e)} className="flex gap-2">
        <Input
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder="Teach JARVIS a fact about you…"
          aria-label="New memory"
          className="min-w-0 flex-1"
        />
        <Button type="submit" disabled={busy || !content.trim()}>
          Remember
        </Button>
      </form>
    </SectionCard>
  );
}
