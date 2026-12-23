"use client";

import type { RefObject } from "react";
import type { UIMessage } from "ai";
import { Check, TriangleAlert } from "lucide-react";
import { AdviceCard, errorText, LoadingTip, parseAdvice } from "@/components/chat/parity/ChatExtras";
import { Notice } from "@/components/shared/kit";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { firstText } from "@/lib/chat-sessions";
import { cn } from "@/lib/cn";
import { AssistantMessage } from "./AssistantMessage";
import { UserMessage, type Editing } from "./UserMessage";

type Props = {
  messages: UIMessage[];
  streaming: boolean;
  toolSteps: { label: string; running: boolean }[];
  followups: string[];
  onFollowupPick: (f: string) => void;
  editing: Editing;
  setEditing: (e: Editing) => void;
  saveEdit: (id: string, text: string) => void;
  copy: (id: string, text: string) => void;
  copiedIdx: string | null;
  readAloud: (id: string, text: string) => void;
  speakingIdx: string | null;
  rate: (id: string, value: "up" | "down") => void;
  ratings: Record<string, "up" | "down">;
  regenerate: (messageId: string) => void;
  interim: string;
  storageOffline: boolean;
  error: string;
  bottomRef: RefObject<HTMLDivElement | null>;
  onSelectVersion?: (id: string, i: number) => void;
  onDelete?: (id: string) => void;
  onApprove?: (r: { id: string; approved: boolean; reason?: string }) => void;
  onDismissError?: () => void;
};

/** Transcript: messages with per-message actions, follow-up suggestions,
 * live tool steps, and the storage/error banners. */
export function MessageList({ messages, streaming, toolSteps, followups, onFollowupPick, editing, setEditing, saveEdit, copy, copiedIdx, readAloud, speakingIdx, rate, ratings, regenerate, interim, storageOffline, error, bottomRef, onSelectVersion, onDelete, onApprove, onDismissError }: Props) {
  const lastId = messages[messages.length - 1]?.id;
  const lastUserId = messages.findLast((x) => x.role === "user")?.id;
  return (
    <main className="no-scrollbar mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col gap-6 overflow-x-hidden overflow-y-auto px-4 py-4 md:px-6 [&>*]:shrink-0">
      {messages.map((m, i) => {
        if (m.role === "user") {
          return (
            <UserMessage
              key={m.id}
              message={m}
              streaming={streaming}
              showActions={m.id === lastUserId && !streaming}
              editing={editing}
              setEditing={setEditing}
              saveEdit={saveEdit}
              copy={copy}
              copied={copiedIdx === m.id}
            />
          );
        }
        const isLast = m.role === "assistant" && lastId === m.id;
        const asked = messages.slice(0, i).findLast((x) => x.role === "user");
        return (
          <AssistantMessage
            key={m.id}
            message={m}
            question={asked ? firstText(asked) : ""}
            isLast={isLast}
            streaming={streaming}
            showThinking={isLast && streaming && toolSteps.length === 0}
            copy={copy}
            copied={copiedIdx === m.id}
            readAloud={readAloud}
            speaking={speakingIdx === m.id}
            rate={rate}
            rating={ratings[m.id]}
            regenerate={regenerate}
            onSelectVersion={onSelectVersion}
            onDelete={onDelete}
            onApprove={onApprove}
          />
        );
      })}
      {followups.length > 0 && !streaming && (
        <div className="flex flex-wrap gap-2">
          {followups.map((f) => (
            <Button
              key={f}
              variant="outline"
              onClick={() => onFollowupPick(f)}
              // Long suggestions wrap instead of overflowing on phones.
              className="h-auto max-w-full shrink text-left whitespace-normal"
            >
              {f}
            </Button>
          ))}
        </div>
      )}
      {interim && (
        <div className="ml-auto max-w-[85%] rounded-lg bg-primary px-4 py-2 break-words text-primary-foreground italic">{interim}</div>
      )}
      {toolSteps.length > 0 && (
        <ul className="grid gap-2 text-sm">
          {toolSteps.map((s, i) => (
            <li key={i} className={cn("flex items-center gap-2", !s.running && "text-muted-foreground")}>
              {s.running ? <Spinner /> : <Check className="size-4" aria-hidden />}
              {s.label}
              {s.running ? "…" : ""}
            </li>
          ))}
        </ul>
      )}
      {storageOffline && (
        <Alert>
          <TriangleAlert aria-hidden />
          <AlertTitle>Storage is offline</AlertTitle>
          <AlertDescription>
            Chat history is unavailable right now. Check the server or reset the local database.
          </AlertDescription>
        </Alert>
      )}
      <LoadingTip waiting={streaming && messages[messages.length - 1]?.role === "user"} />
      {error &&
        (parseAdvice(error) ? (
          <AdviceCard error={error} onDismiss={onDismissError} />
        ) : (
          <Notice>
            {errorText(error)} — check the connection, or set the provider in Settings &rarr; AI provider.
          </Notice>
        ))}
      <div ref={bottomRef} />
    </main>
  );
}
