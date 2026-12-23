"use client";

import type { ReactNode, RefObject } from "react";
import { Send, Shield, Square } from "lucide-react";
import { ApprovalActions, DecisionCard, StudioMessage } from "@/components/studio/StudioChat";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import type { CodingPendingApproval, CodingStreamEvent } from "@/lib/coding-agent";
import type { MessageRow } from "./types";

const STARTER_PROMPTS = [
  "Scaffold a clean Next.js + Tailwind app with a dashboard and run tests",
  "Inspect the project files, fix any TypeScript or lint errors, and verify build",
  "Create a REST API with validation and unit tests, then run the test suite",
];

function StarterPrompts({ onPick }: { onPick: (prompt: string) => void }) {
  return (
    <Empty>
      <EmptyHeader>
        <EmptyTitle role="heading" aria-level={2}>
          Build, test, and preview in an isolated Linux sandbox
        </EmptyTitle>
        <EmptyDescription>
          Pi reads your workspace files, edits code, runs npm/git/test commands, and exposes live preview URLs.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        {/* h-auto: the prompts wrap onto several lines. */}
        {STARTER_PROMPTS.map((sp) => (
          <Button
            key={sp}
            variant="outline"
            onClick={() => onPick(sp)}
            className="h-auto w-full shrink justify-start text-left whitespace-normal"
          >
            {sp}
          </Button>
        ))}
      </EmptyContent>
    </Empty>
  );
}

function EventBadge({ children }: { children: ReactNode }) {
  return (
    <Badge variant="outline" className="max-w-full shrink">
      <span className="truncate font-mono">{children}</span>
    </Badge>
  );
}

function liveEventLabel(ev: CodingStreamEvent) {
  if (ev.type === "tool-call") return `Running ${ev.name}`;
  if (ev.type === "file-change") return `${ev.action} ${ev.path}`;
  if (ev.type === "terminal") return `$ ${ev.command.slice(0, 40)}`;
  return ev.type;
}

function Message({ message, streaming }: { message: MessageRow; streaming: boolean }) {
  const events = Array.isArray(message.events) ? message.events : [];
  if (message.role !== "user" && !message.content && !streaming && events.length === 0) return null;
  const shown = events.filter((ev) => ev.type === "file-change" || ev.type === "tool-call").slice(0, 12);
  const text = message.content || (streaming ? "Thinking..." : "");
  return (
    <>
      {text && <StudioMessage role={message.role}>{text}</StudioMessage>}
      {shown.length > 0 && (
        <div className="flex max-w-[90%] flex-wrap gap-1.5">
          {shown.map((ev, idx) => (
            <EventBadge key={idx}>{ev.type === "file-change" ? `${ev.action}: ${ev.path}` : `tool: ${ev.name}`}</EventBadge>
          ))}
        </div>
      )}
    </>
  );
}

function LiveProgress({ status, reasoning, events }: { status: string | null; reasoning: string; events: CodingStreamEvent[] }) {
  return (
    // Only the status line is announced; the reasoning changes on every token.
    <Alert role={undefined}>
      <Spinner aria-hidden />
      {status && <AlertTitle role="status">{status}</AlertTitle>}
      <AlertDescription className="min-w-0">
        {reasoning && <p className="line-clamp-4 font-mono break-words">{reasoning}</p>}
        {events.length > 0 && (
          <div className="flex max-w-full flex-wrap gap-1.5">
            {events.slice(-8).map((ev, i) => (
              <EventBadge key={i}>{liveEventLabel(ev)}</EventBadge>
            ))}
          </div>
        )}
      </AlertDescription>
    </Alert>
  );
}

function Composer({
  prompt,
  setPrompt,
  streaming,
  onSend,
  onStop,
}: {
  prompt: string;
  setPrompt: (value: string) => void;
  streaming: boolean;
  onSend: () => void;
  onStop: () => void;
}) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSend();
      }}
      className="flex shrink-0 items-end gap-2 border-t p-3"
    >
      <Textarea
        rows={1}
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            onSend();
          }
        }}
        aria-label="Message to the coding agent"
        placeholder="Ask Pi to build a feature, install packages, run tests, or fix errors..."
        className="max-h-36 min-w-0 flex-1 resize-none"
      />
      {streaming ? (
        <Button variant="outline" onClick={onStop}>
          <Square aria-hidden /> Stop
        </Button>
      ) : (
        <Button type="submit" disabled={!prompt.trim()}>
          <Send aria-hidden /> Run
        </Button>
      )}
    </form>
  );
}

/** Transcript, live progress, approvals and the prompt composer. */
export function AgentPane({
  messages,
  streaming,
  liveStatus,
  liveReasoning,
  liveEvents,
  pendingApprovals,
  onRespond,
  prompt,
  setPrompt,
  onSend,
  onStop,
  endRef,
}: {
  messages: MessageRow[];
  streaming: boolean;
  liveStatus: string | null;
  liveReasoning: string;
  liveEvents: CodingStreamEvent[];
  pendingApprovals: CodingPendingApproval[];
  onRespond: (approvalId: string, approved: boolean) => void;
  prompt: string;
  setPrompt: (value: string) => void;
  onSend: (overridePrompt?: string) => void;
  onStop: () => void;
  endRef: RefObject<HTMLDivElement | null>;
}) {
  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
        {messages.length === 0 ? (
          <StarterPrompts onPick={onSend} />
        ) : (
          messages.map((m) => <Message key={m.id} message={m} streaming={streaming} />)
        )}
        {streaming && (liveStatus || liveReasoning || liveEvents.length > 0) && (
          <LiveProgress status={liveStatus} reasoning={liveReasoning} events={liveEvents} />
        )}
        {pendingApprovals.map((p) => (
          <DecisionCard
            key={p.approvalId}
            icon={<Shield aria-hidden />}
            title={`Approval required: ${p.name}`}
            actions={<ApprovalActions disabled={streaming} onDecide={(approved) => onRespond(p.approvalId, approved)} />}
          >
            <pre className="max-h-24 overflow-auto rounded-md bg-muted p-2 font-mono text-xs break-words whitespace-pre-wrap">
              {typeof p.input === "string" ? p.input : JSON.stringify(p.input, null, 2).slice(0, 600)}
            </pre>
          </DecisionCard>
        ))}
        <div ref={endRef} />
      </div>
      <Composer prompt={prompt} setPrompt={setPrompt} streaming={streaming} onSend={() => onSend()} onStop={onStop} />
    </>
  );
}
