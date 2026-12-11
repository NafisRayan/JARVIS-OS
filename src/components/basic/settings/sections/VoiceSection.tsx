"use client";

import { VOICE_OPTIONS, DEFAULT_VOICE } from "@/lib/voices";
import type { SettingsShape } from "./api";
import { inputCls, labelCls } from "../fields";

type Props = {
  s: SettingsShape;
  patch: (p: Partial<SettingsShape>) => void;
};

/** TTS voice + speech-to-text key. */
export function VoiceSection({ s, patch }: Props) {
  return (
    <>
      <h2 className="text-sm font-medium text-foreground">Voice</h2>
      <label className={labelCls}>
        TTS voice (Kokoro neural voices, free)
        <select value={VOICE_OPTIONS.some((v) => v.value === s.ttsVoice) ? s.ttsVoice : DEFAULT_VOICE} onChange={(e) => patch({ ttsVoice: e.target.value })} className={inputCls}>
          {VOICE_OPTIONS.map((v) => (
            <option key={v.value} value={v.value}>
              {`${v.name} (${v.desc})`}
            </option>
          ))}
        </select>
      </label>
      <label className={labelCls}>
        Speech-to-text API key (Groq — free at console.groq.com; enables instant
        voice transcription in browsers where native speech is blocked)
        <input type="password" value={s.sttApiKey} onChange={(e) => patch({ sttApiKey: e.target.value })} placeholder={s.sttApiKeySet ? "•••••••• saved — type to replace" : "gsk_..."} autoComplete="off" className={inputCls} />
      </label>
    </>
  );
}
