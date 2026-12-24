"use client";

import { Plus, Trash2 } from "lucide-react";
import { IconButton } from "@/components/shared/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { SessionSummary } from "./types";

/** Create, switch and delete browser sessions. */
export function SessionBar({
  sessions,
  selectedId,
  newName,
  setNewName,
  creating,
  onCreate,
  onSelect,
  onDelete,
}: {
  sessions: SessionSummary[];
  selectedId: number | null;
  newName: string;
  setNewName: (value: string) => void;
  creating: boolean;
  onCreate: () => void;
  onSelect: (id: number) => void;
  onDelete: (id: number) => void;
}) {
  return (
    <div className="grid shrink-0 grid-cols-1 gap-2 border-b border-hairline-soft p-[15px]">
      <div className="flex gap-2">
        <Input
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="New browser session…"
          aria-label="New browser session name"
          className="flex-1"
        />
        <Button variant="secondary" disabled={creating} onClick={onCreate} aria-label="Create browser session">
          <Plus aria-hidden /> New
        </Button>
      </div>
      {sessions.length > 0 && (
        <ul aria-label="Browser sessions" className="flex min-w-0 gap-2 overflow-x-auto p-1">
          {sessions.map((s) => (
            <li key={s.id} className="flex shrink-0 items-center">
              <Button
                size="sm"
                variant={s.id === selectedId ? "secondary" : "ghost"}
                aria-current={s.id === selectedId ? "true" : undefined}
                onClick={() => onSelect(s.id)}
              >
                <span className="max-w-32 truncate">{s.name}</span>
              </Button>
              <IconButton label={`Delete ${s.name}`} size="icon-sm" onClick={() => onDelete(s.id)}>
                <Trash2 aria-hidden />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
