"use client";

import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { useSpeechInput } from "./useSpeechInput";
import { useWhisper } from "./useWhisper";

export type VoicePhase = "idle" | "listening" | "transcribing" | "loading";

type Engine = "native" | "whisper-device" | "whisper-cloud";

/* Remembered engine choice — a tiny localStorage-backed store so the
 * preference is read without a hydration mismatch (server: "native"). */
const ENGINE_KEY = "jarvis-stt-engine";
const engineListeners = new Set<() => void>();

function readEngine(): Engine {
  try {
    const saved = localStorage.getItem(ENGINE_KEY);
    if (saved === "whisper-cloud" || saved === "whisper-device") return saved;
  } catch {
    // privacy mode
  }
  return "native";
}

function writeEngine(next: Engine) {
  try {
    localStorage.setItem(ENGINE_KEY, next);
  } catch {
    // privacy mode: the choice just isn't remembered
  }
  engineListeners.forEach((l) => l());
}

function subscribeEngine(listener: () => void) {
  engineListeners.add(listener);
  return () => engineListeners.delete(listener);
}

/* Unified voice input:
 * - Chrome/Edge: native Web Speech API (instant, live interim transcript).
 * - Fallback when native is missing or its speech service is blocked
 *   (Brave, Firefox, VPNs/adblockers): Groq cloud STT if a key is set,
 *   otherwise on-device Whisper. The choice is remembered across sessions
 *   so there is no repeated "try native, fail, switch" delay. */
export function useVoiceInput(onTranscript: (text: string) => void, opts: { cloudStt: boolean }) {
  const native = useSpeechInput(onTranscript);
  const deviceWhisper = useWhisper(onTranscript, "device");
  const cloudWhisper = useWhisper(onTranscript, "cloud");
  const saved = useSyncExternalStore(subscribeEngine, readEngine, () => "native" as const);

  const fallbackEngine: Engine = opts.cloudStt ? "whisper-cloud" : "whisper-device";
  // Native unsupported entirely (Firefox/Brave) → straight to the fallback.
  const engine: Engine = saved === "native" && !native.supported ? fallbackEngine : saved;
  const useNative = engine === "native";
  const fallback = opts.cloudStt ? cloudWhisper : deviceWhisper;
  const { start: nativeStart, stop: nativeStop, errorCode: nativeErrorCode, clearError: nativeClearError } = native;
  const { start: fallbackStart, stop: fallbackStop, clearError: fallbackClearError } = fallback;

  const start = useCallback(() => {
    if (useNative) {
      nativeStart();
      return;
    }
    if (saved !== fallbackEngine) writeEngine(fallbackEngine);
    fallbackStart();
  }, [useNative, nativeStart, saved, fallbackEngine, fallbackStart]);

  const stop = useCallback(() => {
    nativeStop();
    fallbackStop();
  }, [nativeStop, fallbackStop]);

  // Native speech service unreachable → switch engines for good and retry.
  useEffect(() => {
    if (!useNative) return;
    if (nativeErrorCode === "network" || nativeErrorCode === "service-not-allowed") {
      nativeClearError();
      writeEngine(fallbackEngine);
      fallbackStart();
    }
  }, [useNative, nativeErrorCode, nativeClearError, fallbackEngine, fallbackStart]);

  const phase: VoicePhase = useMemo(() => {
    if (useNative) return native.listening ? "listening" : "idle";
    if (fallback.phase === "recording") return "listening";
    if (fallback.phase === "transcribing") return "transcribing";
    if (fallback.phase === "loading") return "loading";
    return "idle";
  }, [useNative, native.listening, fallback.phase]);

  const clearError = useCallback(() => {
    nativeClearError();
    fallbackClearError();
  }, [nativeClearError, fallbackClearError]);

  return {
    listening: phase === "listening",
    /** Always true: on-device Whisper works wherever getUserMedia does. */
    supported: true,
    interim: useNative ? native.interim : "",
    error: useNative ? native.error : fallback.error,
    errorCode: useNative ? nativeErrorCode : "",
    phase,
    start,
    stop,
    clearError,
  };
}
