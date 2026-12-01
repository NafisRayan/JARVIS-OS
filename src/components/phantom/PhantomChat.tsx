"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useChat } from "@ai-sdk/react";
import type { AgentMode } from "@/lib/jarvis-agent";
import { useVoiceOut } from "@/components/VoiceOut";
import { useVoiceInput } from "@/components/useVoiceInput";
import { firstText, statusLabel, type Msg, type Session } from "./phantomHelpers";
import { Mic, Square, ArrowUp, ImagePlus, ChevronDown } from "lucide-react";

type Bootstrap = {
  messages: Msg[];
  model: string;
  visionCapable: boolean;
  cloudStt: boolean;
  storageError?: boolean;
};

const MODES: Array<{ value: AgentMode; label: string }> = [
  { value: "chat", label: "CHAT" },
  { value: "research", label: "DEEP RESEARCH" },
];

export default function PhantomChat({
  bootstrap,
  soundOn,
  portalTarget,
}: {
  bootstrap: Bootstrap;
  soundOn: boolean;
  portalTarget: HTMLElement;
}) {
  const [mode, setMode] = useState<AgentMode>("chat");
  const [model, setModel] = useState(bootstrap.model);
  const [modelMenu, setModelMenu] = useState(false);
  const [models, setModels] = useState<string[] | null>(null);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [modelQuery, setModelQuery] = useState("");
  const [error, setError] = useState("");
  const [followups, setFollowups] = useState<string[]>([]);
  const [imageB64, setImageB64] = useState<string | null>(null);
  const [copiedIdx, setCopiedIdx] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const modeIndRef = useRef<HTMLSpanElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const mutedRef = useRef(!soundOn);
  const { speak, stop: stopSpeech } = useVoiceOut();

  // chrome SOUND toggle ↔ TTS mute bridge
  useEffect(() => {
    mutedRef.current = !soundOn;
    if (!soundOn) stopSpeech();
  }, [soundOn, stopSpeech]);

  const syncMessages = useCallback(() => {
    dispatchEvent(new CustomEvent("phantom-messages"));
  }, []);

  const chat = useChat({
    id: "jarvis-phantom",
    messages: bootstrap.messages,
    onFinish: ({ message }) => {
      const text = message.parts
        .filter((p): p is { type: "text"; text: string } => p.type === "text")
        .map((p) => p.text)
        .join("\n");
      if (text.trim() && !mutedRef.current) speak(text).catch(() => {});
      syncMessages();
    },
    onError: (e) => setError(e.message),
  });
  const { messages, sendMessage, status, stop, regenerate, setMessages, clearError } = chat;
  const streaming = status === "submitted" || status === "streaming";

  // keep the sessions overlay in sync when history changes for any reason
  useEffect(() => {
    syncMessages();
  }, [messages, syncMessages]);

  // follow-ups: fetched once a reply finishes
  const lastMessage = messages[messages.length - 1];
  useEffect(() => {
    if (streaming) return;
    const text = lastMessage && lastMessage.role === "assistant" ? firstText(lastMessage).trim() : "";
    if (!text) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setFollowups([]);
      return;
    }
    let cancelled = false;
    const t = setTimeout(() => {
      fetch("/api/followups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reply: text }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (!cancelled && Array.isArray(d?.suggestions) && d.suggestions.length) setFollowups(d.suggestions);
        })
        .catch(() => {});
    }, 500);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [streaming, lastMessage]);

  useEffect(() => {
    if (streaming) bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [streaming, messages]);

  const send = useCallback(
    (text: string, image: string | null) => {
      const trimmed = text.trim();
      if ((!trimmed && !image) || streaming) return;
      stopSpeech();
      setError("");
      clearError();
      setFollowups([]);
      setImageB64(null);
      sendMessage(
        {
          text: trimmed,
          ...(image ? { files: [{ type: "file" as const, mediaType: "image/jpeg", url: image }] } : {}),
        },
        { body: { mode } },
      );
    },
    [streaming, sendMessage, clearError, stopSpeech, mode],
  );

  // slide the mode-toggle indicator under the active pill
  useEffect(() => {
    const move = () => {
      const wrap = modeIndRef.current?.parentElement;
      const active = wrap?.querySelector("button.active") as HTMLElement | undefined;
      const ind = modeIndRef.current;
      if (wrap && active && ind) {
        ind.style.left = `${active.offsetLeft}px`;
        ind.style.width = `${active.offsetWidth}px`;
      }
    };
    move();
    const t = setTimeout(move, 120); // re-measure after fonts settle
    return () => clearTimeout(t);
  }, [mode]);

  // close the model menu on outside click (search resets when opening)
  useEffect(() => {
    if (!modelMenu) return;
    const onDoc = (e: MouseEvent) => {
      const t = e.target as HTMLElement;
      if (!t.closest(".chat-modelmenu") && !t.closest(".chat-modelbtn")) setModelMenu(false);
    };
    document.addEventListener("click", onDoc);
    return () => document.removeEventListener("click", onDoc);
  }, [modelMenu]);

  // mic — declared before the chrome-wiring effect that starts it
  const { listening, supported, interim, error: sttError, start: startVoice, stop: stopMic } = useVoiceInput(
    (text) => send(text, imageB64),
    { cloudStt: bootstrap.cloudStt },
  );

  // wire the clone chrome (Let's Talk = voice, session overlay rows, seeds) to this chat
  useEffect(() => {
    const onNew = () => {
      setMessages([]);
      setFollowups([]);
      setError("");
      clearError();
      syncMessages();
    };
    const onOpenSession = (e: Event) => {
      const s = (e as CustomEvent<Session>).detail;
      if (!s) return;
      setMessages(s.messages);
      setFollowups([]);
      setError("");
      clearError();
    };
    const onSeed = (e: Event) => {
      // eslint-disable-next-line react-hooks/immutability -- seed text is pre-fill, not mutation
      setInput((e as CustomEvent<string>).detail ?? "");
    };
    const onVoice = () => {
      // "Let's Talk": chat view + mic listening (replies auto-speak when SOUND is ON)
      startVoice();
    };
    addEventListener("phantom-new-session", onNew);
    addEventListener("phantom-open-session", onOpenSession);
    addEventListener("phantom-seed", onSeed);
    addEventListener("phantom-voice", onVoice);
    return () => {
      removeEventListener("phantom-new-session", onNew);
      removeEventListener("phantom-open-session", onOpenSession);
      removeEventListener("phantom-seed", onSeed);
      removeEventListener("phantom-voice", onVoice);
    };
  }, [setMessages, clearError, syncMessages, startVoice]);

  const canSend = (inputRefText: string) => (inputRefText.trim().length > 0 || imageB64) && !streaming;
  const [input, setInput] = useState("");
  const send_ = () => {
    if (!canSend(input)) return;
    send(input, imageB64);
    setInput("");
  };

  async function onPickImage(file: File) {
    const { promise, resolve, reject } = Promise.withResolvers<string>();
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(file);
    setImageB64(await promise);
  }

  const copy = (m: Msg) => {
    navigator.clipboard.writeText(firstText(m)).then(() => {
      setCopiedIdx(m.id);
      setTimeout(() => setCopiedIdx(null), 1500);
    });
  };

  const view = useMemo(
    () => (
      <div className="chat-inner">
        <div className="chat-label" style={{ position: "relative" }}>
          <span className="dot" /> CHAT —{" "}
          <button
            className="chat-modelbtn"
            title="Change model"
            onClick={() => {
              setModelMenu((open) => {
                if (!open) setModelQuery(""); // reset search each time it opens
                return !open;
              });
              if (!models) {
                setModelsLoading(true);
                fetch("/api/models")
                  .then((r) => (r.ok ? r.json() : null))
                  .then((d) => {
                    setModels(d?.models ?? []);
                    setModelsLoading(false);
                  })
                  .catch(() => {
                    setModelsLoading(false);
                    setModelMenu(false);
                  });
              }
            }}
          >
            {model || "NO MODEL"} <ChevronDown size={14} className="inline-block -mt-0.5" />
          </button>
          {modelMenu && (
            <div className="chat-modelmenu">
              <input
                className="chat-modelsearch"
                placeholder="SEARCH MODELS"
                value={modelQuery}
                onChange={(e) => setModelQuery(e.target.value)}
                autoComplete="off"
                autoFocus
              />
              <div className="chat-modellist">
                {modelsLoading && <div className="chat-modelitem empty">LOADING…</div>}
                {models?.length === 0 && (
                  <div className="chat-modelitem empty">NO MODELS — SET BASE URL + KEY IN SETTINGS</div>
                )}
                {models &&
                  models
                    .filter((m) => !modelQuery || m.toLowerCase().includes(modelQuery.toLowerCase()))
                    .map((m) => (
                      <button
                        key={m}
                        className={`chat-modelitem${m === model ? " active" : ""}`}
                        onClick={() => {
                          fetch("/api/models", {
                            method: "PATCH",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ model: m }),
                          })
                            .then((r) => (r.ok ? setModel(m) : setError("Model change failed")))
                            .catch(() => {});
                          setModelMenu(false);
                          setModelQuery("");
                        }}
                      >
                        {m}
                      </button>
                    ))}
                {models && models.filter((m) => !modelQuery || m.toLowerCase().includes(modelQuery.toLowerCase())).length === 0 && (
                  <div className="chat-modelitem empty">NO MATCHES</div>
                )}
              </div>
            </div>
          )}{" "}
          — {mode.toUpperCase()}
        </div>

        <div className="chat-scroll">
          {bootstrap.storageError && (
            <p className="chat-error" role="alert">
              STORAGE IS OFFLINE — CHAT HISTORY UNAVAILABLE.
            </p>
          )}
          {messages.map((m) => {
            const isUser = m.role === "user";
            const text = firstText(m);
            const toolChips: Array<{ label: string; running: boolean }> = [];
            for (const p of m.parts) {
              if (typeof p.type !== "string" || !p.type.startsWith("tool-")) continue;
              if (!("state" in p)) continue;
              const state = String(p.state);
              const isError = state === "output-error";
              if (state !== "input-streaming" && state !== "input-available" && state !== "output-available" && !isError)
                continue;
              toolChips.push({
                label: statusLabel(p.type.replace("tool-", "")),
                running: state !== "output-available" && !isError,
              });
            }
            return (
              <div key={m.id}>
                {isUser ? (
                  <div className="chat-msg-user-wrap">
                    {m.parts
                      .filter((p): p is Extract<typeof p, { type: "file" }> => p.type === "file")
                      .map((p, i) => (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img key={i} className="chat-user-img" src={p.url} alt="attachment" />
                      ))}
                    {text && <div className="chat-msg-user">{text}</div>}
                  </div>
                ) : (
                  <div className="chat-msg-ai">
                    {toolChips.length > 0 && (
                      <div className="chat-toolchips">
                        {toolChips.map((t, i) => (
                          <i key={i} className={t.running ? "on" : ""}>
                            {t.label}
                          </i>
                        ))}
                      </div>
                    )}
                    <div style={{ whiteSpace: "pre-wrap" }}>{text}</div>
                    {!streaming && (
                      <div className="chat-actions">
                        <button onClick={() => copy(m)}>{copiedIdx === m.id ? "COPIED" : "COPY"}</button>
                        <button onClick={() => regenerate()}>REGENERATE</button>
                        <button
                          onClick={() => {
                            if (!mutedRef.current) speak(text).catch(() => {});
                          }}
                        >
                          READ ALOUD
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {error && (
            <p className="chat-error" role="alert">
              {error}
            </p>
          )}
          {sttError && (
            <p className="chat-error" role="alert">
              {sttError}
            </p>
          )}

          {!streaming && followups.length > 0 && (
            <div className="chat-followups">
              {followups.map((f) => (
                <button key={f} onClick={() => send(f, null)}>
                  {f}
                  <span className="arrow">&#10142;</span>
                </button>
              ))}
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        <div className="chat-compose">
          {imageB64 && (
            <span className="chat-attach">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={imageB64} alt="Attached image" />
              <button onClick={() => setImageB64(null)} aria-label="Remove image">
                ✕
              </button>
            </span>
          )}
          <textarea
            rows={2}
            value={listening ? interim : input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send_();
              }
            }}
            placeholder={listening ? "LISTENING…" : "Type a directive"}
            aria-label="Message"
          />
          <div className="chat-compose-row">
            <div className="chat-modetoggle">
              <span className="chat-mode-ind" ref={modeIndRef} aria-hidden />
              {MODES.map((m) => (
                <button
                  key={m.value}
                  className={`chat-modebtn${mode === m.value ? " active" : ""}`}
                  onClick={() => setMode(m.value)}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <button className="chat-cbtn flex items-center gap-1.5" onClick={() => fileRef.current?.click()}>
              <ImagePlus size={14} /> IMAGE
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
            <span className="spacer" />
            {supported && (
              <button
                className={`chat-cbtn chat-mic ${listening ? "listening" : ""}`}
                onClick={() => (listening ? stopMic() : startVoice())}
              >
                {listening ? <Square size={12} className="inline-block -mt-0.5" /> : <Mic size={14} className="inline-block -mt-0.5" />}{" "}
                {listening ? "LISTENING" : "MIC"}
              </button>
            )}
            {streaming ? (
              <button className="chat-csend" onClick={stop} title="Stop" aria-label="Stop generating">
                <Square size={14} />
              </button>
            ) : (
              <button
                className="chat-csend"
                onClick={send_}
                disabled={!canSend(input)}
                title="Send"
                aria-label="Send"
              >
                <ArrowUp size={18} />
              </button>
            )}
          </div>
        </div>
      </div>
    ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [messages, streaming, error, sttError, followups, mode, model, imageB64, input, listening, interim, copiedIdx, modelMenu, models, modelsLoading, modelQuery, bootstrap.storageError],
  );

  return createPortal(view, portalTarget);
}
