"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export function useVoiceOut() {
  const [muted, setMuted] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    return () => {
      audioRef.current?.pause();
      if (typeof window !== "undefined") window.speechSynthesis?.cancel();
    };
  }, []);

  const stop = useCallback(() => {
    audioRef.current?.pause();
    window.speechSynthesis?.cancel();
    setSpeaking(false);
  }, []);

  const speak = useCallback(
    async (text: string) => {
      if (muted || !text.trim()) return;
      stop();
      try {
        const voice = typeof window !== "undefined" ? localStorage.getItem("jarvis-voice") : null;
        const res = await fetch("/api/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text, ...(voice ? { voice } : {}) }),
        });
        if (!res.ok) throw new Error(`tts ${res.status}`);
        const blob = await res.blob();
        const audio = new Audio(URL.createObjectURL(blob));
        audioRef.current = audio;
        audio.onended = () => setSpeaking(false);
        setSpeaking(true);
        await audio.play();
      } catch {
        // fallback: browser voices
        const synth = window.speechSynthesis;
        if (!synth) {
          setSpeaking(false);
          return;
        }
        const utterance = new SpeechSynthesisUtterance(text);
        const british = synth.getVoices().find((v) => v.lang.startsWith("en-GB"));
        if (british) utterance.voice = british;
        utterance.onend = () => setSpeaking(false);
        setSpeaking(true);
        synth.speak(utterance);
      }
    },
    [muted, stop],
  );

  return { speak, stop, muted, setMuted, speaking };
}
