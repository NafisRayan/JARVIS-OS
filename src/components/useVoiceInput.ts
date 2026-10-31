"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSpeechInput } from "./useSpeechInput";
import { useWhisper } from "./whisperRecorder";

export type VoicePhase = "idle" | "listening" | "transcribing" | "loading";

/* Unified voice input:
 * - Chrome/Edge: native Web Speech API (fast, shows interim transcript).
 * - Everywhere else (Brave, Firefox, VPNs/adblockers blocking Google's
 *   speech service — native fails with a "network" error): automatic
 *   on-device Whisper transcription, no keys, model cached after first use. */
export function useVoiceInput(onTranscript: (text: string) => void) {
  const native = useSpeechInput(onTranscript);
  const whisper = useWhisper(onTranscript);
  const [engine, setEngine] = useState<"auto" | "whisper">("auto");

  const useNative = engine === "auto" && native.supported;

  // Native failed at the network level (blocked/adblocked speech service):
  // silently switch to on-device Whisper.
  useEffect(() => {
    if (engine === "auto" && native.supported) {
      if (native.errorCode === "network" || native.errorCode === "service-not-allowed") {
        setEngine("whisper");
        whisper.start();
      }
    }
  }, [engine, native.supported, native.errorCode, whisper]);

  const start = useCallback(() => {
    if (useNative) native.start();
    else whisper.start();
  }, [useNative, native, whisper]);

  const stop = useCallback(() => {
    if (useNative) native.stop();
    else whisper.stop();
  }, [useNative, native, whisper]);

  const phase: VoicePhase = useMemo(() => {
    if (useNative) return native.listening ? "listening" : "idle";
    if (whisper.phase === "recording") return "listening";
    if (whisper.phase === "transcribing") return "transcribing";
    if (whisper.phase === "loading") return "loading";
    return "idle";
  }, [useNative, native.listening, whisper.phase]);

  const error = useNative ? native.error : whisper.error || native.error;

  return {
    listening: phase === "listening",
    supported: true, // Whisper path works in any modern browser with a mic
    interim: useNative ? native.interim : "",
    error,
    errorCode: useNative ? native.errorCode : "",
    phase,
    start,
    stop,
  };
}
