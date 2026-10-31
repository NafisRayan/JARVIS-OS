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
export function useVoiceInput(
  onTranscript: (text: string) => void,
  opts: { cloudStt: boolean },
) {
  const native = useSpeechInput(onTranscript);
  const deviceWhisper = useWhisper(onTranscript, "device");
  const cloudWhisper = useWhisper(onTranscript, "cloud");
  const [engine, setEngine] = useState<"auto" | "whisper-device" | "whisper-cloud">("auto");

  const useNative = engine === "auto" && native.supported;
  const cloud = opts.cloudStt;

  // Preferred fallback: cloud STT when a key exists, else on-device Whisper.
  const fallback = cloud ? cloudWhisper : deviceWhisper;

  // Native failed at the network level (blocked/adblocked speech service):
  // switch to the fallback engine automatically.
  useEffect(() => {
    if (engine === "auto" && useNative) {
      if (native.errorCode === "network" || native.errorCode === "service-not-allowed") {
        setEngine(cloud ? "whisper-cloud" : "whisper-device");
        fallback.start();
      }
    }
  }, [engine, useNative, native.errorCode, cloud, fallback]);

  const start = useCallback(() => {
    if (useNative) native.start();
    else fallback.start();
  }, [useNative, native, fallback]);

  const stop = useCallback(() => {
    if (useNative) native.stop();
    else fallback.stop();
  }, [useNative, native, fallback]);

  const phase: VoicePhase = useMemo(() => {
    if (useNative) return native.listening ? "listening" : "idle";
    if (fallback.phase === "recording") return "listening";
    if (fallback.phase === "transcribing") return "transcribing";
    if (fallback.phase === "loading") return "loading";
    return "idle";
  }, [useNative, native.listening, fallback.phase]);

  const error = useNative ? native.error : fallback.error || native.error;

  return {
    listening: phase === "listening",
    supported: true, // cloud or on-device fallback works in any modern browser with a mic
    interim: useNative ? native.interim : "",
    error,
    errorCode: useNative ? native.errorCode : "",
    phase,
    start,
    stop,
  };
}
