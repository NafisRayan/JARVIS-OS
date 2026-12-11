"use client";

import { useEffect, useRef, useState } from "react";
import type { UIMessage } from "ai";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/cn";
import { firstText, quizFromMessage, toolChips } from "@/lib/chat-sessions";
import QuizPlayer from "@/components/chat/QuizPlayer";

type Props = {
  messages: UIMessage[];
  streaming: boolean;
  storageError: boolean;
  error: string;
  followups: string[];
  onFollowup: (text: string) => void;
  onRegenerate: () => void;
  onReadAloud: (m: UIMessage) => void;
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

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(t);
  }, [copied]);
  return (
    <button
      type="button"
      onClick={() => void navigator.clipboard.writeText(text).then(() => setCopied(true))}
      className="hover:text-os-bright hover:underline hover:underline-offset-[3px]"
    >
      {copied ? "COPIED" : "COPY"}
    </button>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="my-3.5 self-start rounded-full bg-os-tag px-[18px] py-2.5 font-os-mono text-[11px] text-os-soft">
      {children}
    </p>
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

        {p.messages.map((m) => {
          const text = firstText(m);
          if (m.role === "user") {
            return (
              <div key={m.id} className="my-5 flex flex-col items-end gap-2 sm:my-[26px]">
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
              </div>
            );
          }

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
              {!p.streaming && text && (
                <div className="flex flex-wrap gap-x-[26px] gap-y-2 pt-1.5 pb-[18px] font-os-mono text-[11px] tracking-[0.05em] text-os-soft">
                  <CopyButton text={text} />
                  <button type="button" onClick={p.onRegenerate} className="hover:text-os-bright hover:underline hover:underline-offset-[3px]">
                    REGENERATE
                  </button>
                  <button
                    type="button"
                    onClick={() => p.onReadAloud(m)}
                    className="hover:text-os-bright hover:underline hover:underline-offset-[3px]"
                  >
                    READ ALOUD
                  </button>
                </div>
              )}
            </article>
          );
        })}

        {p.error && <Notice>{p.error}</Notice>}

        {!p.streaming && p.followups.length > 0 && (
          <ul className="flex flex-col gap-0.5 border-t border-os-hairline pt-2" aria-label="Suggested follow-ups">
            {p.followups.map((f) => (
              <li key={f}>
                <button
                  type="button"
                  onClick={() => p.onFollowup(f)}
                  className="flex w-full items-center justify-between gap-4 border-b border-os-bright/10 py-3 text-left text-base font-medium tracking-[-0.015em] transition-colors duration-250 hover:bg-os-bright/[0.045] sm:text-[17px]"
                >
                  {f}
                  <ArrowRight aria-hidden className="size-5 shrink-0 text-os-soft" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <div ref={bottomRef} />
      </div>
    </div>
  );
}
