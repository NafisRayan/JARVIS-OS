"use client";

import { useRef, useState } from "react";
import { useVoiceInput } from "@/components/useVoiceInput";
import type { AgentMode } from "@/lib/jarvis-agent";

const MODES: Array<{ value: AgentMode; label: string }> = [
  { value: "chat", label: "CHAT" },
  { value: "research", label: "DEEP RESEARCH" },
];

type Props = {
  mode: AgentMode;
  onMode: (m: AgentMode) => void;
  streaming: boolean;
  cloudStt: boolean;
  onSend: (text: string, image: string | null) => void;
  onStop: () => void;
  inputRef?: React.RefObject<HTMLTextAreaElement | null>;
};

export default function Composer({ mode, onMode, streaming, cloudStt, onSend, onStop }: Props) {
  const [input, setInput] = useState("");
  const [imageB64, setImageB64] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const { listening, supported, interim, error: sttError, start, stop } = useVoiceInput(
    (text) => onSend(text, imageB64),
    { cloudStt },
  );

  const canSend = (input.trim().length > 0 || imageB64) && !streaming;

  const send = () => {
    if (!canSend) return;
    onSend(input, imageB64);
    setInput("");
    setImageB64(null);
  };

  async function onPickImage(file: File) {
    const { promise, resolve, reject } = Promise.withResolvers<string>();
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(file);
    setImageB64(await promise);
  }

  return (
    <div className="ph-composer">
      {imageB64 && (
        <span className="ph-attach">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={imageB64} alt="Attached image" />
          <button className="ph-attach-remove" onClick={() => setImageB64(null)} aria-label="Remove image">
            ✕
          </button>
        </span>
      )}

      <div className="ph-modes">
        {MODES.map((m) => (
          <button key={m.value} className={mode === m.value ? "active" : ""} onClick={() => onMode(m.value)}>
            {m.label}
          </button>
        ))}
        <button
          className="ph-attach-btn"
          onClick={() => fileRef.current?.click()}
          title="Attach an image"
        >
          + IMAGE
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void onPickImage(f);
            e.target.value = "";
          }}
        />
      </div>

      <div className="ph-composer-row">
        <textarea
          ref={textareaRef}
          rows={1}
          value={listening ? interim : input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send();
            }
          }}
          placeholder={listening ? "LISTENING…" : "TYPE A DIRECTIVE"}
          aria-label="Message"
        />

        {supported && (
          <button
            className={`ph-mic ${listening ? "listening" : ""}`}
            onClick={() => (listening ? stop() : start())}
            title={listening ? "Stop listening" : "Voice input"}
          >
            {listening ? "■ STOP" : "● MIC"}
          </button>
        )}

        {streaming ? (
          <button className="ph-send" onClick={onStop} title="Stop" aria-label="Stop generating">
            ■
          </button>
        ) : (
          <button className="ph-send" onClick={send} disabled={!canSend} title="Send" aria-label="Send">
            ↑
          </button>
        )}
      </div>

      {sttError && (
        <p className="ph-error" role="alert" style={{ marginTop: 10 }}>
          {sttError}
        </p>
      )}
    </div>
  );
}
