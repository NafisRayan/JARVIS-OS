"use client";

import type { Dispatch, FormEvent, SetStateAction } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Field, Hint, IconButton } from "@/components/shared/kit";
import { Option, SelectMenu } from "@/components/shared/select-menu";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import type { CodingRuntime } from "@/lib/coding-agent";
import type { EngineStatus, WorkspaceDraft, WorkspaceSummary } from "./types";

const STATUS_LABEL: Record<WorkspaceSummary["status"], string> = {
  idle: "Idle",
  running: "Running",
  stopped: "Stopped",
  error: "Error",
  "waiting-approval": "Needs approval",
};

export function WorkspaceStatusBadge({ status }: { status: WorkspaceSummary["status"] }) {
  return (
    <Badge variant={status === "error" ? "destructive" : status === "waiting-approval" ? "default" : "secondary"}>
      {STATUS_LABEL[status]}
    </Badge>
  );
}

function CreateForm({
  draft,
  setDraft,
  onSubmit,
  onCancel,
}: {
  draft: WorkspaceDraft;
  setDraft: Dispatch<SetStateAction<WorkspaceDraft>>;
  onSubmit: (e: FormEvent) => void;
  onCancel: () => void;
}) {
  return (
    <form onSubmit={onSubmit} className="grid gap-4 border-b border-hairline-soft p-[15px]">
      <Field label="Name">
        {(id) => (
          <Input
            id={id}
            value={draft.name}
            onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
            placeholder="e.g. SaaS App"
            maxLength={80}
            required
          />
        )}
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Runtime">
          {(id) => (
            <SelectMenu
              id={id}
              className="w-full"
              value={draft.runtime}
              onChange={(v) => setDraft((d) => ({ ...d, runtime: v as CodingRuntime }))}
            >
              <Option value="node24">Node 24</Option>
              <Option value="node22">Node 22</Option>
              <Option value="python3.13">Python 3.13</Option>
            </SelectMenu>
          )}
        </Field>
        <Field label="Preview port">
          {(id) => (
            <Input
              id={id}
              type="number"
              value={draft.port}
              onChange={(e) => setDraft((d) => ({ ...d, port: Number(e.target.value) || 3000 }))}
              min={1024}
              max={65535}
            />
          )}
        </Field>
      </div>
      <div className="flex gap-2">
        <Button type="submit" className="flex-1">
          Create
        </Button>
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/** Workspace picker: the desktop rail and the mobile drawer both render it. */
export function WorkspaceList({
  workspaces,
  selectedId,
  loading,
  status,
  creating,
  setCreating,
  draft,
  setDraft,
  onCreate,
  onSelect,
  onDelete,
}: {
  workspaces: WorkspaceSummary[];
  selectedId: number | null;
  loading: boolean;
  status: EngineStatus | null;
  creating: boolean;
  setCreating: Dispatch<SetStateAction<boolean>>;
  draft: WorkspaceDraft;
  setDraft: Dispatch<SetStateAction<WorkspaceDraft>>;
  onCreate: (e: FormEvent) => void;
  onSelect: (id: number) => void;
  onDelete: (id: number) => void;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b border-hairline-soft p-[15px]">
        <Button variant="secondary" className="w-full" aria-expanded={creating} onClick={() => setCreating((v) => !v)}>
          <Plus aria-hidden /> New workspace
        </Button>
      </div>

      {creating && <CreateForm draft={draft} setDraft={setDraft} onSubmit={onCreate} onCancel={() => setCreating(false)} />}

      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {loading ? (
          <div role="status" aria-label="Loading workspaces" className="grid gap-2">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : workspaces.length === 0 ? (
          <Hint className="p-2">No workspaces yet. Create one or send a prompt to auto-create one.</Hint>
        ) : (
          <ul className="grid gap-1">
            {workspaces.map((ws) => (
              <li key={ws.id} className="flex min-w-0 items-center gap-1">
                {/* h-auto: the button holds two lines. */}
                <Button
                  variant={ws.id === selectedId ? "secondary" : "ghost"}
                  aria-current={ws.id === selectedId ? "true" : undefined}
                  onClick={() => onSelect(ws.id)}
                  className="h-auto min-h-11 min-w-0 flex-1 shrink justify-start rounded-xl py-2.5 text-left"
                >
                  <span className="grid min-w-0 flex-1 gap-0.5">
                    <span className="truncate text-row">{ws.name}</span>
                    <span className="truncate text-xs font-normal text-muted-foreground">
                      {STATUS_LABEL[ws.status]} · {ws.runtime} · :{ws.previewPort}
                    </span>
                  </span>
                </Button>
                <IconButton label={`Delete ${ws.name}`} size="icon-sm" onClick={() => onDelete(ws.id)}>
                  <Trash2 aria-hidden />
                </IconButton>
              </li>
            ))}
          </ul>
        )}
      </div>

      {status && (
        <div className="grid gap-1 border-t border-hairline-soft p-[15px] text-sm text-muted-foreground">
          <div className="flex items-center justify-between gap-2">
            <span>Pi Sandbox</span>
            <Badge variant={status.sandboxConfigured ? "secondary" : "outline"}>
              {status.sandboxConfigured ? "Ready" : "Not configured"}
            </Badge>
          </div>
          <div className="truncate">Model: {status.model || "Not set"}</div>
        </div>
      )}
    </div>
  );
}
