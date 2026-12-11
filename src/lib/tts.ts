import { getSettings } from "@/lib/settings";
import { DEFAULT_VOICE, KNOWN_VOICES } from "@/lib/voices";
import { updateSettings } from "@/lib/settings";
import { synthesizeInWorker } from "@/lib/ttsWorker";

/** Synthesize speech to a WAV buffer with the configured (or given) Kokoro
 *  voice. Runs in a worker thread — ONNX inference must never block the main
 *  event loop. */
export async function synthesizeSpeech(text: string, voice?: string): Promise<Buffer> {
  const settingsVoice = (await getSettings()).ttsVoice;
  const requested = voice ?? settingsVoice;
  const chosen = KNOWN_VOICES.has(requested) ? requested : DEFAULT_VOICE;
  // One-time migration (QA-11): a stored voice from the retired Edge-TTS era
  // (e.g. "en-GB-RyanNeural") is not a Kokoro id — persist the mapped default
  // so Settings reflects what actually plays. Only when the caller didn't
  // pass an explicit override.
  if (!voice && requested && requested !== chosen) {
    void updateSettings({ ttsVoice: chosen }).catch(() => {});
  }
  // Local CPU synthesis is near real-time — keep interactive requests short.
  return synthesizeInWorker(text.slice(0, 1000), chosen);
}
