"use client";

import { Check, Copy, RefreshCw, ThumbsDown, ThumbsUp, Volume2, VolumeX } from "lucide-react";
import type { UIMessage } from "ai";
import QuizPlayer from "@/components/chat/QuizPlayer";
import { ApprovalCards, GenerationMetaLine, MessageActions, ThinkingBlock } from "@/components/chat/parity/ChatExtras";
import { IconButton, Tip } from "@/components/shared/kit";
import { Badge } from "@/components/ui/badge";
import { Spinner } from "@/components/ui/spinner";
import { firstText, quizFromMessage } from "@/lib/chat-sessions";
import { Markdown } from "./Markdown";

type Props = {
  message: UIMessage;
  /** The user turn this answers (for sharing). */
  question: string;
  isLast: boolean;
  streaming: boolean;
  /** Shown while the reply has no content and no tool is running yet. */
  showThinking: boolean;
  copy: (id: string, text: string) => void;
  copied: boolean;
  readAloud: (id: string, text: string) => void;
  speaking: boolean;
  rate: (id: string, value: "up" | "down") => void;
  rating?: "up" | "down";
  regenerate: (messageId: string) => void;
  onSelectVersion?: (id: string, i: number) => void;
  onDelete?: (id: string) => void;
  onApprove?: (r: { id: string; approved: boolean; reason?: string }) => void;
};

function webSources(m: UIMessage): { title: string; url: string }[] {
  const ws = m.parts.find(
    (part): part is Extract<typeof part, { type: "tool-web_search"; state: "output-available" }> =>
      part.type === "tool-web_search" && part.state === "output-available",
  ) as { output?: { results?: { title: string; url: string }[] } } | undefined;
  return ws?.output?.results ?? [];
}

function Sources({ sources }: { sources: { title: string; url: string }[] }) {
  if (!sources.length) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {sources.slice(0, 3).map((src) => (
        <Tip key={src.url} label={src.title}>
          <Badge variant="outline" asChild>
            <a href={src.url} target="_blank" rel="noreferrer" aria-label={src.title}>
              {new URL(src.url).hostname.replace(/^www\./, "")}
            </a>
          </Badge>
        </Tip>
      ))}
    </div>
  );
}

/** Assistant turn: thinking, approvals, markdown reply, sources, quiz and actions. */
export function AssistantMessage({ message: m, question, isLast, streaming, showThinking, copy, copied, readAloud, speaking, rate, rating, regenerate, onSelectVersion, onDelete, onApprove }: Props) {
  const text = firstText(m);
  const quiz = quizFromMessage(m);
  const sources = webSources(m);
  const hasContent = !!text || sources.length > 0 || !!quiz;
  return (
    <div className="min-w-0">
      <ThinkingBlock message={m} streaming={isLast && streaming} />
      {onApprove && <ApprovalCards message={m} isLast={isLast} respond={onApprove} />}
      {hasContent ? (
        <div className="flex min-w-0 flex-col gap-3">
          {text && <Markdown text={text} />}
          <Sources sources={sources} />
          {quiz && (
            <div className="grid gap-3">
              <p className="font-medium">{quiz.title}</p>
              <QuizPlayer quiz={quiz} />
            </div>
          )}
          {text && !(isLast && streaming) && (
            <div className="flex flex-wrap items-center gap-1 text-muted-foreground">
              <IconButton label="Copy message" size="icon-sm" onClick={() => copy(m.id, text)}>
                {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
              </IconButton>
              <IconButton label={speaking ? "Stop reading" : "Read aloud"} size="icon-sm" onClick={() => readAloud(m.id, text)}>
                {speaking ? <VolumeX aria-hidden /> : <Volume2 aria-hidden />}
              </IconButton>
              <IconButton
                label="Good response"
                size="icon-sm"
                variant={rating === "up" ? "secondary" : "ghost"}
                aria-pressed={rating === "up"}
                onClick={() => rate(m.id, "up")}
              >
                <ThumbsUp aria-hidden />
              </IconButton>
              <IconButton
                label="Bad response"
                size="icon-sm"
                variant={rating === "down" ? "secondary" : "ghost"}
                aria-pressed={rating === "down"}
                onClick={() => rate(m.id, "down")}
              >
                <ThumbsDown aria-hidden />
              </IconButton>
              <IconButton label="Regenerate" size="icon-sm" onClick={() => regenerate(m.id)} disabled={streaming}>
                <RefreshCw aria-hidden />
              </IconButton>
              <div className="ml-auto">
                <MessageActions
                  hideCopy
                  message={m}
                  question={question}
                  streaming={streaming}
                  onDelete={onDelete ? () => onDelete(m.id) : undefined}
                  onSelectVersion={onSelectVersion ? (i) => onSelectVersion(m.id, i) : undefined}
                />
              </div>
            </div>
          )}
          <GenerationMetaLine message={m} />
        </div>
      ) : showThinking ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Spinner /> Thinking…
        </div>
      ) : null}
    </div>
  );
}
