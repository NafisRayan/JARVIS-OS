"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSpeechInput } from "./useSpeechInput";
import { useWhisper } from "./whisperRecorder";

export type VoicePhase = "idle" | "listening" | "transcribing" | "loading";

type Engine = "native" | "whisper-device" | "whisper-cloud";

/* Unified voice input:
 * - Chrome/Edge: native Web Speech API (instant, live interim transcript).
 * - Fallback when native is missing or its speech service is blocked
 *   (Brave, Firefox, VPNs/adblockers): Groq cloud STT if a key is set,
 *   otherwise on-device Whisper. The choice is remembered across sessions
 *   so there is no repeated "try native, fail, switch" delay. */
export function useVoiceInput(
  onTranscript: (text: string) => void,
  opts: { cloudStt: boolean },
) {
  const native = useSpeechInput(onTranscript);
  const deviceWhisper = useWhisper(onTranscript, "device");
  const cloudWhisper = useWhisper(onTranscript, "cloud");
  const [engine, setEngine] = useState<Engine>(() => {
    try {
      const saved = localStorage.getItem("jarvis-stt-engine");
      if (saved === "whisper-cloud" || saved === "whisper-device") return saved;
    } catch {
      // SSR / privacy mode
    }
    return "native";
  });
  const engineRef = useRef(engine);
  engineRef.current = engine;

  const useNative = engine === "native" && native.supported;
  const fallback = opts.cloudStt ? cloudWhisper : deviceWhisper;

  // Native unsupported entirely (Firefox/Brave) → straight to the fallback.
  useEffect(() => {
    if (!native.supported && engine === "native") {
      const next = opts.cloudStt ? "whisper-cloud" : "whisper-device";
      setEngine(next);
      try {
        localStorage.setItem("jarvis-stt-engine", next);
      } catch {}
    }
  }, [native.supported, engine, opts.cloudStt]);

  const start = useCallback(() => {
    if (engineRef.current === "native" && native.supported) {
      native.start();
    } else {
      const next = opts.cloudStt ? "whisper-cloud" as const : "whisper-device" as const;
      setEngine(next);
      try {
        localStorage.setItem("jarvis-stt-engine", next);
      } catch {}
      fallback.start();
    }
  }, [native.start, native.supported, fallback, opts.cloudStt]);

  const stop = useCallback(() => {
    native.stop();
    fallback.stop();
  }, [native.stop, fallback]);

  // Auto-switch on native failure modes, remembered for future sessions.
  useEffect(() => {
    if (engineRef.current !== "native") return;
    if (native.errorCode === "network" || native.errorCode === "service-not-allowed") {
      const next = opts.cloudStt ? "whisper-cloud" : "whisper-device";
      setEngine(next);
      try {
        localStorage.setItem("jarvis-stt-engine", next);
      } catch {}
      fallback.start();
    }
  }, [native.errorCode, opts.cloudStt, fallback]);

  const phase: VoicePhase = useMemo(() => {
    if (useNative) return native.listening ? "listening" : "idle";
    if (fallback.phase === "recording") return "listening";
    if (fallback.phase === "transcribing") return "transcribing";
    if (fallback.phase === "loading") return "loading";
    return "idle";
  }, [useNative, native.listening, fallback.phase]);

  const error = engine === "native" ? native.error : fallback.error || native.error;

  return {
    listening: phase === "listening",
    supported: true,
    interim: engine === "native" ? native.interim : "",
    error,
    errorCode: engine === "native" ? native.errorCode : "",
    phase,
    start,
    stop,
  };
}
