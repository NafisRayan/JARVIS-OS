"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/* On-device Whisper transcription with automatic silence detection.
 * Used as the fallback engine when the browser has no Web Speech API
 * or when Chrome's speech service is unreachable (VPN/adblock/Brave). */

/** Whisper model + language from Settings → Voice input (fetched once). */
let prefsPromise: Promise<{ model: string; language: string }> | null = null;
function sttPrefs() {
  prefsPromise ??= fetch("/api/settings")
    .then((r) => (r.ok ? r.json() : {}))
    .then((s: { sttModel?: string; sttLanguage?: string }) => ({ model: s.sttModel ?? "whisper-base", language: s.sttLanguage ?? "en" }))
    .catch(() => ({ model: "whisper-base", language: "en" }));
  return prefsPromise;
}
if (typeof window !== "undefined") {
  window.addEventListener("jarvis:settings", () => {
    prefsPromise = null;
  });
}

export type WhisperPhase = "idle" | "recording" | "loading" | "transcribing";

export function useWhisper(
  onTranscript: (text: string) => void,
  backend: "device" | "cloud" = "device",
) {
  const [phase, setPhase] = useState<WhisperPhase>("idle");
  const [error, setError] = useState("");
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const timerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const cancelledRef = useRef(false);
  const onTranscriptRef = useRef(onTranscript);
  useEffect(() => {
    onTranscriptRef.current = onTranscript;
  });

  function ensureWorker(): Worker {
    if (workerRef.current) return workerRef.current;
    const w = new Worker("/whisper-worker.js", { type: "module" });
    workerRef.current = w;
    return w;
  }

  const cleanupMedia = useCallback(() => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    timerRef.current = null;
    rafRef.current = null;
    recorderRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    audioCtxRef.current?.close().catch(() => {});
    audioCtxRef.current = null;
  }, []);

  const stop = useCallback(() => {
    // Recorder stop triggers onstop → transcribe; if nothing was recorded, just clean up.
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    } else {
      cleanupMedia();
      setPhase("idle");
    }
  }, [cleanupMedia]);

  const start = useCallback(() => {
    if (phase !== "idle") return;
    setError("");
    cancelledRef.current = false;
    setPhase("recording");

    (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (cancelledRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;

        const ctx = new AudioContext();
        audioCtxRef.current = ctx;
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 512;
        ctx.createMediaStreamSource(stream).connect(analyser);
        const buf = new Float32Array(analyser.fftSize);

        // Silence detection: stop 1.5s after level drops (min 700ms recorded).
        const startedAt = performance.now();
        let spoke = false;
        let silentSince: number | null = null;
        const tick = () => {
          analyser.getFloatTimeDomainData(buf);
          let sum = 0;
          for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
          const rms = Math.sqrt(sum / buf.length);
          const now = performance.now();
          if (rms > 0.015) {
            spoke = true;
            silentSince = null;
          } else if (spoke && silentSince === null) {
            silentSince = now;
          }
          const elapsed = now - startedAt;
          const silentFor = silentSince ? now - silentSince : 0;
          if ((spoke && silentFor > 1500 && elapsed > 1200) || elapsed > 20_000) {
            stop();
            return;
          }
          rafRef.current = requestAnimationFrame(tick);
        };
        rafRef.current = requestAnimationFrame(tick);

        const recorder = new MediaRecorder(stream);
        recorderRef.current = recorder;
        const chunks: Blob[] = [];
        recorder.ondataavailable = (e) => {
          if (e.data.size > 0) chunks.push(e.data);
        };
        recorder.onstop = async () => {
          cleanupMedia();
          if (cancelledRef.current) {
            setPhase("idle");
            return;
          }
          const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
          if (blob.size < 1200) {
            // effectively silence
            setPhase("idle");
            return;
          }
          setPhase("transcribing");
          try {
            if (backend === "cloud") {
              const form = new FormData();
              form.set("audio", blob, "recording.webm");
              const res = await fetch("/api/stt", { method: "POST", body: form });
              const data = (await res.json().catch(() => null)) as { text?: string; error?: string } | null;
              setPhase("idle");
              if (!res.ok || !data) {
                setError(data?.error ?? `Transcription failed (${res.status})`);
                return;
              }
              if (data.text) onTranscriptRef.current(data.text);
              return;
            }

            const arrayBuffer = await blob.arrayBuffer();
            const decodeCtx = new AudioContext({ sampleRate: 16_000 });
            const decoded = await decodeCtx.decodeAudioData(arrayBuffer);
            decodeCtx.close().catch(() => {});
            // mono merge + 16k (AudioContext already resamples to 16k)
            let audio = decoded.getChannelData(0);
            if (decoded.numberOfChannels > 1) {
              const merged = new Float32Array(decoded.length);
              for (let c = 0; c < decoded.numberOfChannels; c++) {
                const ch = decoded.getChannelData(c);
                for (let i = 0; i < ch.length; i++) merged[i] += ch[i] / decoded.numberOfChannels;
              }
              audio = merged;
            }
            const worker = ensureWorker();
            worker.onmessage = (e: MessageEvent) => {
              const msg = e.data || {};
              if (msg.type === "loading") {
                setPhase("loading");
                return;
              }
              if (msg.type === "result") {
                setPhase("idle");
                if (msg.text) onTranscriptRef.current(msg.text);
                return;
              }
              if (msg.type === "error") {
                setPhase("idle");
                setError(`On-device transcription failed: ${msg.message}`);
              }
            };
            const pref = await sttPrefs();
            worker.postMessage({ type: "transcribe", audio, model: pref.model, language: pref.language });
          } catch (err) {
            cleanupMedia();
            setPhase("idle");
            setError(`Could not process the recording: ${err instanceof Error ? err.message : "unknown"}`);
          }
        };
        recorder.start(250);
      } catch (err) {
        cleanupMedia();
        setPhase("idle");
        setError(
          err instanceof DOMException && err.name === "NotAllowedError"
            ? "Microphone blocked — allow mic access for this site, then tap the mic again."
            : `Microphone unavailable: ${err instanceof Error ? err.message : "unknown"}`,
        );
      }
    })();
  }, [backend, cleanupMedia, phase, stop]);

  const cancel = useCallback(() => {
    cancelledRef.current = true;
    stop();
  }, [stop]);

  useEffect(() => () => {
    cancelledRef.current = true;
    cleanupMedia();
    workerRef.current?.terminate();
    workerRef.current = null;
  }, [cleanupMedia]);

  const clearError = useCallback(() => setError(""), []);

  return { phase, error, start, stop, cancel, clearError };
}
