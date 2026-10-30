"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useVoiceOut } from "@/components/VoiceOut";
import { useSpeechInput } from "@/components/useSpeechInput";

type Msg = { role: "user" | "assistant"; content: string };

export default function ChatPage() {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [visionCapable, setVisionCapable] = useState(false);
  const [imageB64, setImageB64] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const greetedRef = useRef(false);
  const { speak, muted, setMuted, speaking } = useVoiceOut();
  const { listening, supported, interim, start, stop } = useSpeechInput((text) =>
    send(text),
  );

  const scrollToBottom = useCallback(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, status, scrollToBottom]);

  useEffect(() => {
    fetch("/api/settings")
      .then((r) => (r.ok ? r.json() : null))
      .then((s) => {
        if (s) setVisionCapable(Boolean(s.visionCapable));
      })
      .catch(() => {});

    fetch("/api/history")
      .then((r) => (r.ok ? r.json() : null))
      .then((h) => {
        const history: Msg[] = h?.messages ?? [];
        setMessages(history);
        if (!history.length && !greetedRef.current) {
          greetedRef.current = true;
          const local = new Date().toISOString();
          fetch(`/api/greeting?local=${encodeURIComponent(local)}&headlines=1`)
            .then((r) => (r.ok ? r.json() : null))
            .then((g) => {
              if (!g?.text) return;
              setMessages([{ role: "assistant", content: g.text }]);
              speak(g.text);
            })
            .catch(() => {});
        }
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const send = useCallback(
    async (text: string, image?: string | null) => {
      const trimmed = text.trim();
      if (!trimmed || streaming) return;
      setError("");
      setStreaming(true);
      setStatus("");
      setInput("");
      setImageB64(null);
      setMessages((prev) => [...prev, { role: "user", content: trimmed }]);

      let assistantText = "";
      setMessages((prev) => [...prev, { role: "assistant", content: "" }]);
      const updateLast = (patch: (m: Msg) => Msg) =>
        setMessages((prev) => {
          const copy = [...prev];
          copy[copy.length - 1] = patch(copy[copy.length - 1]);
          return copy;
        });

      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: trimmed, imageB64: image ?? undefined }),
        });
        if (!res.ok || !res.body) {
          const err = (await res.json().catch(() => null)) as { error?: string } | null;
          throw new Error(err?.error ?? `request failed (${res.status})`);
        }
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let done = false;
        while (!done) {
          const { done: rd, value } = await reader.read();
          if (rd) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";
          for (const line of lines) {
            const t = line.trim();
            if (!t.startsWith("data:")) continue;
            const payload = t.slice(5).trim();
            if (payload === "[DONE]") {
              done = true;
              continue;
            }
            let evt: { delta?: string; tool?: string; error?: string; done?: boolean };
            try {
              evt = JSON.parse(payload);
            } catch {
              continue;
            }
            if (evt.delta) {
              assistantText += evt.delta;
              updateLast((m) => ({ ...m, content: assistantText }));
            } else if (evt.tool) {
              setStatus(`Working: ${evt.tool}…`);
            } else if (evt.error) {
              setError(evt.error);
            } else if (evt.done) {
              done = true;
            }
          }
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Something went wrong");
      } finally {
        setStreaming(false);
        setStatus("");
        if (!assistantText.trim()) {
          updateLast((m) => ({ ...m, content: m.content || "(JARVIS did not reply — see error above.)" }));
        } else {
          speak(assistantText);
        }
      }
    },
    [streaming, speak],
  );

  async function onPickImage(file: File) {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
    setImageB64(dataUrl);
  }

  const busy = streaming || listening;

  return (
    <div className="mx-auto flex h-screen w-full max-w-3xl flex-col">
      <header className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
        <div className="flex items-center gap-2">
          <span
            className={`h-2.5 w-2.5 rounded-full ${
              speaking
                ? "animate-pulse bg-sky-400"
                : busy
                  ? "animate-pulse bg-amber-400"
                  : "bg-emerald-500"
            }`}
          />
          <h1 className="text-sm font-semibold tracking-[0.3em] text-sky-400">
            J.A.R.V.I.S.
          </h1>
        </div>
        <div className="flex items-center gap-3 text-sm">
          <button
            onClick={() => (muted ? setMuted(false) : setMuted(true))}
            className="rounded-md border border-zinc-700 px-2 py-1 hover:bg-zinc-800"
            title={muted ? "Unmute voice" : "Mute voice"}
          >
            {muted ? "🔇" : "🔊"}
          </button>
          <Link
            href="/settings"
            className="rounded-md border border-zinc-700 px-2 py-1 hover:bg-zinc-800"
          >
            Settings
          </Link>
        </div>
      </header>

      <main className="flex-1 space-y-4 overflow-y-auto px-4 py-6">
        {messages.map((m, i) => (
          <div
            key={i}
            className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
              m.role === "user"
                ? "ml-auto bg-sky-500/15 text-sky-100"
                : "bg-zinc-900 text-zinc-200"
            }`}
          >
            <span className="mb-1 block text-[10px] uppercase tracking-wider text-zinc-500">
              {m.role === "user" ? "You" : "JARVIS"}
            </span>
            {m.content || "…"}
          </div>
        ))}
        {interim && (
          <div className="max-w-[85%] rounded-2xl bg-zinc-900/50 px-4 py-3 text-sm italic text-zinc-400">
            {interim}
          </div>
        )}
        {status && (
          <p className="text-center text-xs text-amber-400/80">{status}</p>
        )}
        {error && (
          <p className="rounded-lg border border-red-900/50 bg-red-950/40 px-4 py-2 text-xs text-red-300">
            {error}
          </p>
        )}
        <div ref={bottomRef} />
      </main>

      <footer className="border-t border-zinc-800 px-4 py-3">
        {imageB64 && (
          <p className="mb-2 text-xs text-sky-400">Image attached ✓</p>
        )}
        <div className="flex items-end gap-2">
          <button
            onClick={() => (listening ? stop() : start())}
            disabled={!supported || streaming}
            title={supported ? "Talk to JARVIS" : "Speech recognition not supported in this browser"}
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border text-lg ${
              listening
                ? "animate-pulse border-amber-400 bg-amber-500/20 text-amber-300"
                : "border-zinc-700 text-zinc-300 hover:bg-zinc-800 disabled:opacity-40"
            }`}
          >
            🎙
          </button>
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send(input, imageB64);
              }
            }}
            rows={1}
            placeholder={listening ? "Listening…" : "Type a message, or press the mic…"}
            className="max-h-32 flex-1 resize-none rounded-xl border border-zinc-700 bg-zinc-950 px-4 py-3 text-sm outline-none focus:border-sky-500"
          />
          {visionCapable && (
            <label className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full border border-zinc-700 text-lg text-zinc-300 hover:bg-zinc-800">
              📎
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) onPickImage(f);
                }}
              />
            </label>
          )}
          <button
            onClick={() => send(input, imageB64)}
            disabled={streaming || !input.trim()}
            className="h-11 shrink-0 rounded-xl bg-sky-500 px-5 text-sm font-medium text-zinc-950 hover:bg-sky-400 disabled:opacity-40"
          >
            Send
          </button>
        </div>
      </footer>
    </div>
  );
}
