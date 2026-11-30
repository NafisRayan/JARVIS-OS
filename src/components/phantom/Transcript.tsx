"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useState } from "react";
import type { UIMessage } from "ai";
import { firstText, statusLabel } from "./phantomHelpers";

type Props = {
  messages: UIMessage[];
  streaming: boolean;
  error: string;
  followups: string[];
  speakingIdx: string | null;
  onFollowup: (text: string) => void;
  onRegenerate: () => void;
  bottomRef: React.RefObject<HTMLDivElement | null>;
};

export default function Transcript({
  messages,
  streaming,
  error,
  followups,
  speakingIdx,
  onFollowup,
  onRegenerate,
  bottomRef,
}: Props) {
  const [copiedIdx, setCopiedIdx] = useState<string | null>(null);

  const copy = (m: UIMessage) => {
    navigator.clipboard.writeText(firstText(m)).then(() => {
      setCopiedIdx(m.id);
      setTimeout(() => setCopiedIdx(null), 1500);
    });
  };

  return (
    <div className="ph-transcript">
      {messages.map((m) => {
        const isUser = m.role === "user";
        const text = firstText(m);

        // Live tool steps from streamed tool parts (input-* = executing).
        const toolChips: Array<{ label: string; running: boolean }> = [];
        for (const p of m.parts) {
          if (typeof p.type !== "string" || !p.type.startsWith("tool-")) continue;
          if (!("state" in p)) continue;
          const state = p.state as string;
          const isError = state === "output-error";
          if (state !== "input-streaming" && state !== "input-available" && state !== "output-available" && !isError)
            continue;
          toolChips.push({ label: statusLabel(p.type.replace("tool-", "")), running: state !== "output-available" && !isError });
        }

        // Attached image thumbnails on user messages.
        const images: string[] = isUser
          ? m.parts
              .filter((p): p is Extract<typeof p, { type: "file" }> => {
                return p.type === "file" && "url" in p && typeof p.url === "string";
              })
              .map((p) => p.url)
          : [];

        return (
          <div key={m.id} className={isUser ? "ph-msg-user" : "ph-msg-assistant"}>
            {toolChips.length > 0 && (
              <div className="ph-toolchips">
                {toolChips.map((t, i) => (
                  <span key={i} className={`ph-toolchip ${t.running ? "running" : ""}`}>
                    [{t.label}]
                  </span>
                ))}
              </div>
            )}

            {images.map((url, i) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={i} src={url} alt="attachment" style={{ width: 96, height: 96, objectFit: "cover", borderRadius: 8, marginBottom: 8, border: "1px solid var(--ph-hairline)" }} />
            ))}

            {isUser ? (
              text
            ) : (
              <>
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{text}</ReactMarkdown>
                <div className="ph-actions">
                  <button onClick={() => copy(m)}>{copiedIdx === m.id ? "COPIED" : "COPY"}</button>
                  <span className={speakingIdx === m.id ? "on" : ""}>
                    {speakingIdx === m.id ? "SPEAKING" : ""}
                  </span>
                  {!streaming && <button onClick={onRegenerate}>REGENERATE</button>}
                </div>
              </>
            )}
          </div>
        );
      })}

      {error && (
        <p className="ph-error" role="alert">
          {error}
        </p>
      )}

      {!streaming && followups.length > 0 && (
        <div className="ph-followups">
          {followups.map((f) => (
            <button key={f} onClick={() => onFollowup(f)}>
              {f} →
            </button>
          ))}
        </div>
      )}

      <div ref={bottomRef} />
    </div>
  );
}
