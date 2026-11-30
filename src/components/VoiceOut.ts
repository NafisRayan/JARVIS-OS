"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { speechText } from "@/lib/speech";

export function useVoiceOut() {
  const [muted, setMuted] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  // Each speak/stop bumps the epoch; stale playback is discarded instead of
  // stacking on top of newer speech.
  const epochRef = useRef(0);

  useEffect(() => {
    return () => {
      epochRef.current++;
      audioRef.current?.pause();
      if (typeof window !== "undefined") window.speechSynthesis?.cancel();
    };
  }, []);

  const stop = useCallback(() => {
    epochRef.current++;
    audioRef.current?.pause();
    const src = audioRef.current?.src;
    if (src?.startsWith("blob:")) URL.revokeObjectURL(src);
    audioRef.current = null;
    if (typeof window !== "undefined") window.speechSynthesis?.cancel();
    setSpeaking(false);
  }, []);

  useEffect(() => {
    return () => {
      epochRef.current++;
      audioRef.current?.pause();
      const src = audioRef.current?.src;
      if (src?.startsWith("blob:")) URL.revokeObjectURL(src);
      if (typeof window !== "undefined") window.speechSynthesis?.cancel();
    };
  }, []);

  const speak = useCallback(
    async (text: string) => {
      const clean = speechText(text);
      if (muted || !clean) return;
      const myEpoch = ++epochRef.current;
      audioRef.current?.pause();
      const staleSrc = audioRef.current?.src;
      if (staleSrc?.startsWith("blob:")) URL.revokeObjectURL(staleSrc);
      if (typeof window !== "undefined") window.speechSynthesis?.cancel();
      setSpeaking(true);
      const superseded = () => epochRef.current !== myEpoch;
      try {
        const voice = typeof window !== "undefined" ? localStorage.getItem("jarvis-voice") : null;
        const res = await fetch("/api/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: clean, ...(voice ? { voice } : {}) }),
        });
        if (!res.ok) throw new Error(`tts ${res.status}`);
        if (superseded()) return;
        const blob = await res.blob();
        if (superseded()) return;
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        audioRef.current = audio;
        audio.onended = () => {
          URL.revokeObjectURL(url);
          if (superseded()) return;
          setSpeaking(false);
        };
        await audio.play();
      } catch {
        if (superseded()) return;
        // fallback: browser voices
        const synth = window.speechSynthesis;
        if (!synth) {
          setSpeaking(false);
          return;
        }
        const utterance = new SpeechSynthesisUtterance(clean);
        const british = synth.getVoices().find((v) => v.lang.startsWith("en-GB"));
        if (british) utterance.voice = british;
        utterance.onend = () => {
          if (superseded()) return;
          setSpeaking(false);
        };
        synth.speak(utterance);
      }
    },
    [muted],
  );

  return { speak, stop, muted, setMuted, speaking };
}
