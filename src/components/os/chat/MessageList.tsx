"use client";

import { useEffect, useRef } from "react";
import type { UIMessage } from "ai";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { Paperclip, X } from "lucide-react";
import { firstText, quizFromMessage, toolChips } from "@/lib/chat-sessions";
import QuizPlayer from "@/components/chat/QuizPlayer";
import {
  AdviceCard,
  ApprovalCards,
  attachmentName,
  errorText,
  GenerationMetaLine,
  isAttachmentText,
  LoadingTip,
  MessageActions,
  parseAdvice,
  ThinkingBlock,
} from "@/components/chat/parity/ChatExtras";
import { IconButton, Notice } from "@/components/shared/kit";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

type Props = {
  messages: UIMessage[];
  streaming: boolean;
  storageError: boolean;
  error: string;
  followups: string[];
  onFollowup: (text: string) => void;
  onRegenerate: (id?: string) => void;
  onReadAloud: (m: UIMessage) => void;
  onSelectVersion: (id: string, i: number) => void;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
  onApprove: (r: { id: string; approved: boolean; reason?: string }) => void;
  onDismissError: () => void;
};

/** react-markdown passes its AST `node` in props; keep it off the DOM. */
function dom<P extends { node?: unknown }>(props: P): Omit<P, "node"> {
  const rest = { ...props };
  delete rest.node;
  return rest;
}

const md: Components = {
  h1: (props) => <h3 className="mb-3 text-xl font-semibold tracking-tight" {...dom(props)} />,
  h2: (props) => <h4 className="mb-3 text-lg font-semibold tracking-tight" {...dom(props)} />,
  h3: (props) => <h5 className="mb-2 font-semibold" {...dom(props)} />,
  p: (props) => <p className="mb-4 last:mb-0" {...dom(props)} />,
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noreferrer" className="font-medium text-primary underline underline-offset-4">
      {children}
    </a>
  ),
  ul: (props) => <ul className="mb-4 list-disc pl-6 last:mb-0" {...dom(props)} />,
  ol: (props) => <ol className="mb-4 list-decimal pl-6 last:mb-0" {...dom(props)} />,
  pre: (props) => <pre className="mb-4 overflow-x-auto rounded-md border bg-muted p-4 last:mb-0" {...dom(props)} />,
  code: (props) => <code className="font-mono text-[0.9em]" {...dom(props)} />,
  table: (props) => (
    <div className="mb-4 overflow-x-auto last:mb-0">
      <table className="w-full border-collapse text-left" {...dom(props)} />
    </div>
  ),
  th: (props) => <th className="border-b px-3 py-2 font-medium" {...dom(props)} />,
  td: (props) => <td className="border-b px-3 py-2" {...dom(props)} />,
};

/** Scrollable transcript: user bubbles, assistant markdown with tool chips and
 * actions, errors, and follow-up suggestions. Sticks to the bottom while a
 * reply streams. */
export function MessageList(p: Props) {
  const bottomRef = useRef<HTMLDivElement>(null);
  const lastMessage = p.messages.at(-1);

  // Follow the tail: instant jump when the transcript changes (session load,
  // new message), smooth follow while a reply streams.
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: p.streaming ? "smooth" : "auto", block: "end" });
  }, [p.streaming, lastMessage]);

  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6 lg:px-6">
      <div className="mx-auto flex max-w-3xl flex-col gap-6">
        {p.storageError && <Notice>Storage is offline. Chat history is unavailable.</Notice>}

        {p.messages.map((m, idx) => {
          const text = firstText(m);
          const isLast = idx === p.messages.length - 1;
          if (m.role === "user") {
            const files = m.parts.filter((x): x is { type: "text"; text: string } => x.type === "text" && isAttachmentText(x.text));
            return (
              <div key={m.id} className="group flex flex-col items-end gap-2">
                {files.map((f, i) => (
                  <Badge key={`f${i}`} variant="secondary" className="max-w-full">
                    <Paperclip aria-hidden />
                    <span className="truncate">{attachmentName(f.text)}</span>
                  </Badge>
                ))}
                {m.parts.map((part, i) =>
                  part.type === "file" && part.mediaType.startsWith("image/") ? (
                    // User attachments are data URLs: next/image can't optimize them.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img key={i} src={part.url} alt="Attachment" className="w-[200px] max-w-[60%] rounded-lg border" />
                  ) : null,
                )}
                {text && (
                  <p className="max-w-[85%] rounded-lg bg-primary px-4 py-2 text-sm leading-relaxed break-words whitespace-pre-wrap text-primary-foreground">
                    {text}
                  </p>
                )}
                {/* Revealed on hover; always visible on touch, which has none. */}
                <div className="transition-opacity group-hover:opacity-100 focus-within:opacity-100 has-[[aria-expanded=true]]:opacity-100 [@media(hover:hover)]:opacity-0">
                  <MessageActions message={m} streaming={p.streaming} onEdit={() => p.onEdit(m.id)} onDelete={() => p.onDelete(m.id)} />
                </div>
              </div>
            );
          }
          const prevUser = [...p.messages.slice(0, idx)].reverse().find((x) => x.role === "user");

          const chips = toolChips(m);
          const quiz = quizFromMessage(m);
          return (
            <article key={m.id} className="flex min-w-0 flex-col gap-3">
              {chips.length > 0 && (
                <ul className="flex flex-wrap gap-1.5" aria-label="Tools used">
                  {chips.map((c, i) => (
                    <li key={i} className="flex">
                      <Badge variant="secondary">
                        {c.running && <Spinner aria-label="Running" />}
                        {c.label}
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}
              <ThinkingBlock message={m} streaming={p.streaming && isLast} />
              <ApprovalCards message={m} isLast={isLast} respond={p.onApprove} />
              {text && (
                <div className="text-sm leading-relaxed break-words">
                  <ReactMarkdown remarkPlugins={[remarkGfm]} components={md}>
                    {text}
                  </ReactMarkdown>
                </div>
              )}
              {quiz && (
                <div className="flex flex-col gap-3">
                  <p className="text-lg font-semibold">{quiz.title}</p>
                  <QuizPlayer quiz={quiz} />
                </div>
              )}
              <GenerationMetaLine message={m} />
              {!(p.streaming && isLast) && (text || m.parts.length > 0) && (
                <MessageActions
                  message={m}
                  question={prevUser ? firstText(prevUser) : ""}
                  streaming={p.streaming}
                  onRegenerate={() => p.onRegenerate(m.id)}
                  onReadAloud={() => p.onReadAloud(m)}
                  onDelete={() => p.onDelete(m.id)}
                  onSelectVersion={(i) => p.onSelectVersion(m.id, i)}
                />
              )}
            </article>
          );
        })}

        <LoadingTip waiting={p.streaming && lastMessage?.role === "user"} />
        {p.error &&
          (parseAdvice(p.error) ? (
            <AdviceCard error={p.error} onDismiss={p.onDismissError} />
          ) : (
            <Alert variant="destructive">
              <AlertDescription className="flex items-center justify-between gap-2">
                <span className="min-w-0 break-words">{errorText(p.error)}</span>
                <IconButton label="Dismiss notice" size="icon-sm" onClick={p.onDismissError}>
                  <X />
                </IconButton>
              </AlertDescription>
            </Alert>
          ))}

        {!p.streaming && p.followups.length > 0 && (
          <ul className="flex flex-wrap gap-2" aria-label="Suggested follow-ups">
            {p.followups.map((f) => (
              <li key={f} className="flex max-w-full">
                {/* Suggestions can be full sentences: wrap them instead of cutting them off. */}
                <Button variant="outline" size="sm" onClick={() => p.onFollowup(f)} className="h-auto min-h-8 shrink text-left whitespace-normal">
                  {f}
                </Button>
              </li>
            ))}
          </ul>
        )}
        <div ref={bottomRef} />
      </div>
    </div>
  );
}
