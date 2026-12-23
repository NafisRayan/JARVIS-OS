"use client";

import { useEffect, useRef } from "react";
import type { UIMessage } from "ai";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { ArrowRight, X } from "lucide-react";
import { cn } from "@/lib/cn";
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
import { Button } from "@/components/ui/button";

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
  p: (props) => <p className="mb-4 last:mb-0" {...dom(props)} />,
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noreferrer" className="text-os-soft underline underline-offset-[3px]">
      {children}
    </a>
  ),
  ul: (props) => <ul className="mb-4 list-disc pl-6" {...dom(props)} />,
  ol: (props) => <ol className="mb-4 list-decimal pl-6" {...dom(props)} />,
  pre: (props) => (
    <pre
      className="mb-4 overflow-x-auto rounded-[10px] border border-os-hairline bg-os-panel p-4 font-os-mono text-xs"
      {...dom(props)}
    />
  ),
  code: (props) => <code className="font-os-mono text-[0.9em]" {...dom(props)} />,
  table: (props) => (
    <div className="mb-4 overflow-x-auto">
      <table className="w-full border-collapse text-left text-[15px]" {...dom(props)} />
    </div>
  ),
  th: (props) => <th className="border-b border-os-hairline px-3 py-2 font-medium" {...dom(props)} />,
  td: (props) => <td className="border-b border-os-bright/10 px-3 py-2" {...dom(props)} />,
};

function Notice({ children, onDismiss }: { children: React.ReactNode; onDismiss?: () => void }) {
  return (
    <div
      role="alert"
      className="my-3.5 flex items-center gap-2.5 self-start rounded-full bg-os-tag px-[18px] py-2 font-os-mono text-[11px] text-os-soft"
    >
      <span>{children}</span>
      {onDismiss && (
        <Button
          variant="bare"
          size="none"
          onClick={onDismiss}
          aria-label="Dismiss notice"
          className="-mr-1.5 rounded-full p-1 text-os-grey-2 transition-colors hover:bg-os-bright/10 hover:text-os-bright"
        >
          <X className="size-3.5" aria-hidden />
        </Button>
      )}
    </div>
  );
}

/** Scrollable transcript: user pills, assistant markdown with tool chips and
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
    <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-3.5 pb-10 os-scrollbar lg:px-11 lg:pt-[18px]">
      <div className="flex flex-col">
        {p.storageError && <Notice>STORAGE IS OFFLINE — CHAT HISTORY UNAVAILABLE.</Notice>}

        {p.messages.map((m, idx) => {
          const text = firstText(m);
          if (m.role === "user") {
            const files = m.parts.filter((x): x is { type: "text"; text: string } => x.type === "text" && isAttachmentText(x.text));
            return (
              <div key={m.id} className="group my-5 flex flex-col items-end gap-2 sm:my-[26px]">
                {files.map((f, i) => (
                  <span key={`f${i}`} className="rounded-full bg-os-tag px-3 py-1 font-os-mono text-[11px] text-os-soft">
                    📎 {attachmentName(f.text)}
                  </span>
                ))}
                {m.parts.map((part, i) =>
                  part.type === "file" && part.mediaType.startsWith("image/") ? (
                    // User attachments are data URLs: next/image can't optimize them.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      key={i}
                      src={part.url}
                      alt="Attachment"
                      className="w-[200px] max-w-[60%] rounded-[14px] border border-os-hairline"
                    />
                  ) : null,
                )}
                {text && (
                  <p className="max-w-[min(560px,85%)] rounded-[28px] bg-os-pill px-5 py-3.5 text-base leading-[1.45] font-medium break-words whitespace-pre-wrap sm:px-7 sm:py-[18px] sm:text-[17px]">
                    {text}
                  </p>
                )}
                <div className="text-os-soft opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                  <MessageActions message={m} streaming={p.streaming} onEdit={() => p.onEdit(m.id)} onDelete={() => p.onDelete(m.id)} />
                </div>
              </div>
            );
          }
          const prevUser = [...p.messages.slice(0, idx)].reverse().find((x) => x.role === "user");

          const chips = toolChips(m);
          const quiz = quizFromMessage(m);
          return (
            <article key={m.id} className="max-w-[820px] border-t border-os-hairline pt-8 pb-2.5 sm:pt-11">
              {chips.length > 0 && (
                <ul className="mb-4 flex flex-wrap gap-1.5" aria-label="Tools used">
                  {chips.map((c, i) => (
                    <li
                      key={i}
                      className={cn(
                        "rounded-full px-2.5 pt-1 pb-[5px] font-os-mono text-[10px] tracking-[0.05em] whitespace-nowrap",
                        c.running ? "bg-os-bright text-os-ink" : "bg-os-tag text-os-soft",
                      )}
                    >
                      {c.label}
                    </li>
                  ))}
                </ul>
              )}
              <ThinkingBlock message={m} streaming={p.streaming && idx === p.messages.length - 1} />
              <ApprovalCards message={m} isLast={idx === p.messages.length - 1} respond={p.onApprove} />
              <div className="text-base leading-[1.45] font-medium break-words sm:text-[17px]">
                <ReactMarkdown remarkPlugins={[remarkGfm]} components={md}>
                  {text}
                </ReactMarkdown>
              </div>
              {quiz && (
                <div className="mb-4 mt-4">
                  <p className="mb-3 text-lg font-medium text-os-bright">{quiz.title}</p>
                  <QuizPlayer quiz={quiz} variant="os" />
                </div>
              )}
              <GenerationMetaLine message={m} />
              {!(p.streaming && idx === p.messages.length - 1) && (text || m.parts.length > 0) && (
                <div className="pt-1 pb-3 text-os-soft">
                  <MessageActions
                    message={m}
                    question={prevUser ? firstText(prevUser) : ""}
                    streaming={p.streaming}
                    onRegenerate={() => p.onRegenerate(m.id)}
                    onReadAloud={() => p.onReadAloud(m)}
                    onDelete={() => p.onDelete(m.id)}
                    onSelectVersion={(i) => p.onSelectVersion(m.id, i)}
                  />
                </div>
              )}
            </article>
          );
        })}

        <LoadingTip waiting={p.streaming && lastMessage?.role === "user"} />
        {p.error && (parseAdvice(p.error) ? <AdviceCard error={p.error} onDismiss={p.onDismissError} /> : <Notice onDismiss={p.onDismissError}>{errorText(p.error)}</Notice>)}

        {!p.streaming && p.followups.length > 0 && (
          <ul className="flex flex-col gap-0.5 border-t border-os-hairline pt-2" aria-label="Suggested follow-ups">
            {p.followups.map((f) => (
              <li key={f}>
                <Button
                  variant="bare"
                  size="none"
                  onClick={() => p.onFollowup(f)}
                  className="flex w-full items-center justify-between gap-4 border-b border-os-bright/10 py-3 text-left text-base font-medium tracking-[-0.015em] transition-colors duration-250 hover:bg-os-bright/[0.045] sm:text-[17px]"
                >
                  {f}
                  <ArrowRight aria-hidden className="size-5 shrink-0 text-os-soft" />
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
