"use client";

import { Children, memo, useEffect, useRef, type ReactNode } from "react";
import type { UIMessage } from "ai";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { X } from "lucide-react";
import { firstText, quizFromMessage, toolChips } from "@/lib/chat-sessions";
import QuizPlayer from "./QuizPlayer";
import {
  AdviceCard,
  ApprovalCards,
  errorText,
  GenerationMetaLine,
  LoadingTip,
  MessageActions,
  parseAdvice,
  ThinkingBlock,
} from "@/components/chat/parity/ChatExtras";
import { IconButton, Notice, Tip } from "@/components/shared/kit";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { UserMessage } from "./UserMessage";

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
  onEdit: (id: string, text: string) => void;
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

function plainText(children: ReactNode): string {
  return Children.toArray(children)
    .filter((c) => typeof c === "string")
    .join(" ");
}

type Source = { title: string; url: string };

/** Pages the reply's web searches returned, across retries. Search output is
 * untrusted, so only http(s) links are kept. */
function webSources(m: UIMessage): Source[] {
  const byUrl = new Map<string, Source>();
  for (const part of m.parts) {
    if (part.type !== "tool-web_search" || !("state" in part) || part.state !== "output-available") continue;
    for (const s of (part.output as { results?: Source[] } | undefined)?.results ?? []) {
      if (/^https?:\/\//i.test(s?.url ?? "") && URL.canParse(s.url) && !byUrl.has(s.url)) byUrl.set(s.url, s);
    }
  }
  return [...byUrl.values()].slice(0, 3);
}

function Sources({ sources }: { sources: Source[] }) {
  if (!sources.length) return null;
  return (
    <ul aria-label="Sources" className="flex flex-wrap gap-2">
      {sources.map((s) => (
        <li key={s.url} className="flex">
          <Tip label={s.title}>
            <Badge variant="outline" asChild>
              <a href={s.url} target="_blank" rel="noreferrer" aria-label={s.title}>
                {new URL(s.url).hostname.replace(/^www\./, "")}
              </a>
            </Badge>
          </Tip>
        </li>
      ))}
    </ul>
  );
}

const md: Components = {
  h1: (props) => <h3 className="mb-3 text-xl" {...dom(props)} />,
  h2: (props) => <h4 className="mb-3 text-lg font-medium" {...dom(props)} />,
  h3: (props) => <h5 className="mb-2 font-medium" {...dom(props)} />,
  p: (props) => <p className="mb-4 last:mb-0" {...dom(props)} />,
  a: ({ href, children }) =>
    // Generated clips play inline instead of opening as a file.
    href && /^\/api\/videos\/\d+\/?(?:[?#].*)?$/.test(href) ? (
      <video src={href} controls preload="metadata" aria-label={plainText(children) || "Generated video clip"} className="my-2 max-h-72 max-w-full rounded-lg" />
    ) : (
      <a href={href} target="_blank" rel="noreferrer" className="text-link underline-offset-4 hover:underline">
        {children}
      </a>
    ),
  ul: (props) => <ul className="mb-4 list-disc pl-6 last:mb-0" {...dom(props)} />,
  ol: (props) => <ol className="mb-4 list-decimal pl-6 last:mb-0" {...dom(props)} />,
  pre: (props) => <pre className="mb-4 overflow-x-auto rounded-md bg-control p-4 last:mb-0" {...dom(props)} />,
  code: (props) => <code className="font-mono text-[0.9em] tracking-normal" {...dom(props)} />,
  table: (props) => (
    <div className="mb-4 overflow-x-auto last:mb-0">
      <table className="w-full border-collapse text-left" {...dom(props)} />
    </div>
  ),
  th: (props) => <th className="border-b px-3 py-2 text-row font-medium" {...dom(props)} />,
  td: (props) => <td className="border-b border-hairline-soft px-3 py-2 text-row" {...dom(props)} />,
};

/** Memoized: parsing is slow, and only the reply being written changes. */
const Markdown = memo(function Markdown({ text }: { text: string }) {
  return (
    <ReactMarkdown remarkPlugins={[remarkGfm]} components={md}>
      {text}
    </ReactMarkdown>
  );
});

/** Whether a message has anything to show yet. The reply is added empty as soon
 * as the stream opens, well before the model's first word. */
function hasContent(m: UIMessage): boolean {
  return m.parts.some((p) => (p.type === "text" || p.type === "reasoning" ? p.text.trim() !== "" : p.type.startsWith("tool-")));
}

/** Scrollable transcript: user bubbles, assistant markdown with tool chips and
 * actions, errors, and follow-up suggestions. Sticks to the bottom while a
 * reply streams. */
export function MessageList(p: Props) {
  const bottomRef = useRef<HTMLDivElement>(null);
  const lastMessage = p.messages.at(-1);

  // Follow the tail: instant jump when the transcript changes (session load,
  // new message), smooth follow while a reply streams.
  const untouched = !p.messages.some((m) => m.role === "user");
  useEffect(() => {
    if (untouched) return; // keep the headline in view
    bottomRef.current?.scrollIntoView({ behavior: p.streaming ? "smooth" : "auto", block: "end" });
  }, [p.streaming, lastMessage, untouched]);

  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6 lg:px-6">
      <div className="mx-auto flex max-w-3xl flex-col gap-6">
        {/* An untouched chat opens on one statement, like every other view. */}
        {untouched && (
          <h2 className="pt-6 font-display text-4xl font-medium text-balance sm:pt-16">Ask JARVIS anything</h2>
        )}
        {p.storageError && <Notice>Storage is offline. Chat history is unavailable.</Notice>}

        {p.messages.map((m, idx) => {
          const text = firstText(m);
          const isLast = idx === p.messages.length - 1;
          if (m.role === "user") {
            return <UserMessage key={m.id} message={m} streaming={p.streaming} onEdit={p.onEdit} onDelete={p.onDelete} />;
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
                <div className="text-sm break-words">
                  <Markdown text={text} />
                </div>
              )}
              <Sources sources={webSources(m)} />
              {quiz && (
                <div className="flex flex-col gap-3">
                  <p className="text-lg font-medium">{quiz.title}</p>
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

        <LoadingTip waiting={p.streaming && !!lastMessage && (lastMessage.role === "user" || !hasContent(lastMessage))} />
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
                <Button variant="secondary" size="sm" onClick={() => p.onFollowup(f)} className="h-auto min-h-9 shrink rounded-xl py-2.5 text-left whitespace-normal">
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
