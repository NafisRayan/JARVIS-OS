"use client";

import type { RefObject } from "react";
import type { UIMessage } from "ai";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import QuizPlayer from "@/components/chat/QuizPlayer";
import { firstText, quizFromMessage } from "@/lib/chat-sessions";
import { Icon, LogoTile } from "./icons";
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

type Props = {
  messages: UIMessage[];
  streaming: boolean;
  toolSteps: { label: string; running: boolean }[];
  followups: string[];
  onFollowupPick: (f: string) => void;
  editing: { id: string; text: string } | null;
  setEditing: (e: { id: string; text: string } | null) => void;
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

/** Transcript: message bubbles with per-message actions, follow-up chips,
 * live tool steps, and the storage/error banners. */
export function MessageList({ messages, streaming, toolSteps, followups, onFollowupPick, editing, setEditing, saveEdit, copy, copiedIdx, readAloud, speakingIdx, rate, ratings, regenerate, interim, storageOffline, error, bottomRef, onSelectVersion, onDelete, onApprove, onDismissError }: Props) {
  return (
    <main className="no-scrollbar mx-auto w-full max-w-3xl flex-1 space-y-6 overflow-y-auto px-4 pb-44 pt-2 md:px-6">
      {messages.map((m) => {
        const editingMsg = editing;
        const text = firstText(m);
        const quiz = quizFromMessage(m);
        const sources =
          m.role === "assistant"
            ? (() => {
                const ws = m.parts.find(
                  (part): part is Extract<typeof part, { type: "tool-web_search"; state: "output-available" }> =>
                    part.type === "tool-web_search" && part.state === "output-available",
                ) as { output?: { results?: { title: string; url: string }[] } } | undefined;
                return ws?.output?.results ?? [];
              })()
            : [];
        const isLastAssistant =
          m.role === "assistant" && messages[messages.length - 1]?.id === m.id;
        const lastUserId = [...messages].reverse().find((x) => x.role === "user")?.id;
        const showUserActions = m.id === lastUserId && !streaming;
        return m.role === "user" ? (
          <div key={m.id} className="flex flex-col items-end gap-1.5">
            {editingMsg?.id === m.id ? (
              <div className="w-full max-w-[85%] rounded-[20px] bg-surface-hover px-4 py-3">
                <textarea
                  autoFocus
                  value={editingMsg.text}
                  onChange={(e) => setEditing({ id: m.id, text: e.target.value })}
                  rows={2}
                  className="w-full resize-none bg-transparent text-base leading-6 outline-none"
                />
                <div className="mt-2 flex justify-end gap-2">
                  <button
                    onClick={() => setEditing(null)}
                    className="rounded-full border border-border px-4 py-1.5 text-xs font-medium text-muted hover:bg-surface"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={() => saveEdit(m.id, editingMsg.text)}
                    disabled={!editingMsg.text.trim()}
                    className="rounded-full bg-accent px-4 py-1.5 text-xs font-medium text-on-brand hover:bg-accent-hover disabled:opacity-40"
                  >
                    Send
                  </button>
                </div>
              </div>
            ) : (
              <>
                {/* Attachments render as their own rounded cards above the text bubble */}
                {m.parts
                  .filter((part): part is { type: "file"; mediaType: string; url: string } => part.type === "file")
                  .map((part, fi) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img key={fi} src={part.url} alt="Attached" className="max-h-72 max-w-[85%] rounded-2xl object-contain" />
                  ))}
                {m.parts
                  .filter((part): part is { type: "text"; text: string } => part.type === "text" && isAttachmentText(part.text))
                  .map((part, fi) => (
                    <span key={`att${fi}`} className="rounded-full border border-border px-3 py-1 text-xs text-muted">
                      📎 {attachmentName(part.text)}
                    </span>
                  ))}
                {text.trim() && (
                  <div className="grad-brand-deep max-w-[85%] whitespace-pre-wrap rounded-[24px] px-5 py-4 text-base leading-6 text-on-brand">
                    {text}
                  </div>
                )}
                <div className={`flex items-center gap-1 ${showUserActions ? "" : "invisible"}`}>
                  <button
                    onClick={() => copy(m.id, text)}
                    // Nothing to copy on an image-only message; keep the
                    // button in-flow (like the actions row) but untinted.
                    className={`flex h-7 w-7 items-center justify-center rounded-full text-muted hover:bg-surface-hover ${text.trim() ? "" : "invisible"}`}
                    data-tip="Copy message"
                    aria-label="Copy message"
                  >
                    {copiedIdx === m.id ? <Icon.Check className="h-3.5 w-3.5" /> : <Icon.Copy className="h-3.5 w-3.5" />}
                  </button>
                  <button
                    onClick={() => setEditing({ id: m.id, text })}
                    disabled={streaming}
                    className="flex h-7 w-7 items-center justify-center rounded-full text-muted hover:bg-surface-hover disabled:opacity-40"
                    data-tip="Edit message"
                    aria-label="Edit message"
                  >
                    <Icon.Edit className="h-3.5 w-3.5" />
                  </button>
                </div>
              </>
            )}
          </div>
        ) : (
          <div key={m.id} className="min-w-0">
            <ThinkingBlock message={m} streaming={isLastAssistant && streaming} />
            {onApprove && <ApprovalCards message={m} isLast={isLastAssistant} respond={onApprove} />}
            {text || sources.length > 0 || quiz ? (
              // Horizontal scroll for markdown code blocks and tables — the
              // ancestors clip (overflow-hidden), so without this long lines
              // are unreachable on phones (os skin has the same treatment).
              <div className="rounded-3xl border border-border bg-surface px-5 py-4 [&_pre]:overflow-x-auto [&_table]:w-full [&_table]:table-fixed [&_table_wrapper]:overflow-hidden [&_table]:border-collapse [&_td]:break-words [&_th]:break-words">
                {text ? (
                  <div className="text-body text-foreground [&_a]:font-medium [&_a]:text-muted [&_a]:underline [&_h2]:mt-4 [&_h2]:text-lg [&_h2]:font-semibold [&_h3]:mt-3 [&_h3]:font-semibold [&_li]:my-1 [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:my-2 [&_strong]:font-semibold [&_ul]:list-disc [&_ul]:pl-6">
                    <ReactMarkdown
                      remarkPlugins={[remarkGfm]}
                      components={{
                        // Generated video clips render inline instead of as plain links.
                        a: ({ href, children }) => {
                          if (href && /^\/api\/videos\/\d+\/?(?:[?#].*)?$/.test(href)) {
                            const label =
                              typeof children === "string"
                                ? children
                                : Array.isArray(children)
                                  ? children.filter((c): c is string => typeof c === "string").join(" ")
                                  : "";
                            return (
                              <video
                                src={href}
                                controls
                                preload="metadata"
                                aria-label={label || "Generated video clip"}
                                className="my-2 max-h-72 w-auto rounded-xl"
                              />
                            );
                          }
                          return <a href={href}>{children}</a>;
                        },
                      }}
                    >
                      {text}
                    </ReactMarkdown>
                  </div>
                ) : null}
                {sources.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {sources.slice(0, 3).map((src) => (
                      <a
                        key={src.url}
                        href={src.url}
                        target="_blank"
                        rel="noreferrer"
                        className="rounded-full border border-border px-3 py-1.5 text-xs text-muted hover:bg-surface-hover"
                        data-tip={src.title}
                        aria-label={src.title}
                      >
                        {new URL(src.url).hostname.replace(/^www\./, "")}
                      </a>
                    ))}
                  </div>
                )}
                {quiz && (
                  <div className="mt-4">
                    <p className="mb-3 text-lg font-medium">{quiz.title}</p>
                    <QuizPlayer quiz={quiz} />
                  </div>
                )}
                {text && !(isLastAssistant && streaming) && (
                  <div className="mt-3 flex items-center gap-1 border-t border-border pt-3">
                    <button
                      onClick={() => copy(m.id, text)}
                      className="flex h-8 w-8 items-center justify-center rounded-full text-muted hover:bg-surface-hover"
                      data-tip="Copy message"
                      aria-label="Copy message"
                    >
                      {copiedIdx === m.id ? <Icon.Check className="h-4 w-4" /> : <Icon.Copy className="h-4 w-4" />}
                    </button>
                    <button
                      onClick={() => readAloud(m.id, text)}
                      className={`flex h-8 w-8 items-center justify-center rounded-full hover:bg-surface-hover ${speakingIdx === m.id ? "text-foreground" : "text-muted"}`}
                      data-tip={speakingIdx === m.id ? "Stop reading" : "Read aloud"}
                      aria-label={speakingIdx === m.id ? "Stop reading" : "Read aloud"}
                    >
                      <Icon.Volume className="h-4 w-4" muted={speakingIdx === m.id} />
                    </button>
                    <button
                      onClick={() => rate(m.id, "up")}
                      className={`flex h-8 w-8 items-center justify-center rounded-full hover:bg-surface-hover ${ratings[m.id] === "up" ? "text-foreground" : "text-muted"}`}
                      data-tip="Good response"
                      aria-label="Good response"
                    >
                      <Icon.ThumbUp className="h-4 w-4" filled={ratings[m.id] === "up"} />
                    </button>
                    <button
                      onClick={() => rate(m.id, "down")}
                      className={`flex h-8 w-8 items-center justify-center rounded-full hover:bg-surface-hover ${ratings[m.id] === "down" ? "text-foreground" : "text-muted"}`}
                      data-tip="Bad response"
                      aria-label="Bad response"
                    >
                      <Icon.ThumbDown className="h-4 w-4" filled={ratings[m.id] === "down"} />
                    </button>
                    <button
                      onClick={() => regenerate(m.id)}
                      disabled={streaming}
                      className="flex h-8 w-8 items-center justify-center rounded-full text-muted hover:bg-surface-hover disabled:opacity-40"
                      data-tip="Regenerate"
                      aria-label="Regenerate"
                    >
                      <Icon.Refresh className="h-4 w-4" />
                    </button>
                    <span className="ml-auto text-muted">
                      <MessageActions
                        message={m}
                        question={(() => {
                          const i = messages.findIndex((x) => x.id === m.id);
                          const u = [...messages.slice(0, i)].reverse().find((x) => x.role === "user");
                          return u ? firstText(u) : "";
                        })()}
                        streaming={streaming}
                        onDelete={onDelete ? () => onDelete(m.id) : undefined}
                        onSelectVersion={onSelectVersion ? (i) => onSelectVersion(m.id, i) : undefined}
                      />
                    </span>
                  </div>
                )}
                <GenerationMetaLine message={m} />
              </div>
            ) : isLastAssistant && streaming && toolSteps.length === 0 ? (
              <div className="flex items-center gap-3">
                <LogoTile className="h-6 w-6 motion-safe:animate-pulse" />
                <span className="text-lg font-medium text-accent">Thinking…</span>
              </div>
            ) : null}
          </div>
        );
      })}
      {followups.length > 0 && !streaming && (
        <div className="flex flex-wrap gap-2 pt-2">
          {followups.map((f) => (
            <button
              key={f}
              onClick={() => onFollowupPick(f)}
              className="rounded-full border border-border px-4 py-2 text-left text-sm text-foreground hover:bg-surface-hover"
            >
              {f}
            </button>
          ))}
        </div>
      )}
      {interim && (
        <div className="flex justify-end">
          <div className="grad-brand-deep max-w-[85%] rounded-[24px] px-5 py-4 text-base italic leading-6 text-on-brand/90">
            {interim}
          </div>
        </div>
      )}
      {toolSteps.length > 0 && (
        <div className="space-y-2 px-1">
          {toolSteps.map((s, i) => (
            <div key={i} className="flex items-center gap-3">
              <LogoTile className={`h-5 w-5 ${s.running ? "motion-safe:animate-pulse" : "opacity-40"}`} />
              <span className={`text-base font-medium ${s.running ? "text-accent" : "text-muted"}`}>
                {s.label}
                {s.running ? "…" : ""}
              </span>
            </div>
          ))}
        </div>
      )}
      {storageOffline && (
        <p
          role="alert"
          className="rounded-xl border border-warning/50 bg-warning/10 px-4 py-2 text-sm font-medium text-foreground"
        >
          Storage is offline — chat history is unavailable right now. Check the server or reset
          the local database.
        </p>
      )}
      <LoadingTip waiting={streaming && messages[messages.length - 1]?.role === "user"} />
      {error &&
        (parseAdvice(error) ? (
          <AdviceCard error={error} onDismiss={onDismissError} />
        ) : (
          <p className="rounded-xl border border-border bg-surface px-4 py-2 text-sm font-medium text-foreground">
            {errorText(error)} — check the connection, or set the provider in Settings &rarr; AI provider.
          </p>
        ))}
      <div ref={bottomRef} />
    </main>
  );
}
