"use client";

import type { FormEvent, RefObject } from "react";
import { Hand, Play, Send, Shield, Square } from "lucide-react";
import { Hint } from "@/components/shared/kit";
import { ApprovalActions, DecisionCard, StudioMessage } from "@/components/studio/StudioChat";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { BrowserPendingAction } from "@/db/schema";
import type { BrowserMsg, SessionSummary } from "./types";

/** The agent paused: either for an approval or for a manual takeover. */
function PendingActionCard({
  action,
  streaming,
  onResume,
  onDecide,
}: {
  action: BrowserPendingAction;
  streaming: boolean;
  onResume: () => void;
  onDecide: (actionId: string, approved: boolean) => void;
}) {
  if (action.kind === "human") {
    return (
      <DecisionCard
        icon={<Hand aria-hidden />}
        title="Manual takeover needed"
        description={action.reason}
        actions={
          <Button disabled={streaming} onClick={onResume}>
            <Play aria-hidden /> I&apos;ve completed it, resume
          </Button>
        }
      />
    );
  }
  return (
    <DecisionCard
      icon={<Shield aria-hidden />}
      title={`Approval required (${action.tool})`}
      description={action.reason}
      actions={<ApprovalActions disabled={streaming} onDecide={(approved) => onDecide(action.actionId, approved)} />}
    />
  );
}

/** Transcript, activity log, pending action and the instruction composer. */
export function BrowserAgentPane({
  selected,
  messages,
  activityLog,
  streaming,
  prompt,
  setPrompt,
  onSend,
  onStop,
  onResume,
  onDecide,
  endRef,
}: {
  selected: SessionSummary | null;
  messages: BrowserMsg[];
  activityLog: string[];
  streaming: boolean;
  prompt: string;
  setPrompt: (value: string) => void;
  onSend: (e: FormEvent) => void;
  onStop: () => void;
  onResume: () => void;
  onDecide: (actionId: string, approved: boolean) => void;
  endRef: RefObject<HTMLDivElement | null>;
}) {
  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-[15px]">
        {!selected ? (
          <Hint>
            Create a session to let JARVIS browse the web, fill forms, and hand control back to you for logins or CAPTCHAs.
          </Hint>
        ) : messages.length === 0 ? (
          <Hint>
            Ask JARVIS to navigate, research, compare prices, or automate a web task. In <strong>Safe</strong> mode, it pauses
            before sensitive actions.
          </Hint>
        ) : (
          messages.map((m) => (
            <StudioMessage key={m.id} role={m.role}>
              {m.content}
            </StudioMessage>
          ))
        )}

        {activityLog.length > 0 && (
          <div className="rounded-md bg-control p-[15px] text-xs text-muted-foreground">
            {activityLog.slice(-6).map((line, i) => (
              <div key={i} className="truncate">
                → {line}
              </div>
            ))}
          </div>
        )}

        {selected?.pendingAction && (
          <PendingActionCard action={selected.pendingAction} streaming={streaming} onResume={onResume} onDecide={onDecide} />
        )}
        <div ref={endRef} />
      </div>

      <form onSubmit={onSend} className="flex shrink-0 gap-2 border-t border-hairline-soft p-[15px]">
        <Input
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          disabled={!selected || streaming}
          placeholder={selected ? "Tell the browser agent what to do…" : "Create a session first"}
          aria-label="Browser agent instruction"
          className="flex-1"
        />
        {streaming ? (
          <Button variant="secondary" aria-label="Stop browser turn" onClick={onStop}>
            <Square aria-hidden /> Stop
          </Button>
        ) : (
          <Button type="submit" disabled={!selected || !prompt.trim()} aria-label="Run browser instruction">
            <Send aria-hidden /> Run
          </Button>
        )}
      </form>
    </>
  );
}
