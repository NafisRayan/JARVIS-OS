import { getSettings } from "@/lib/settings";
import { DEFAULT_VOICE, KNOWN_VOICES } from "@/lib/voices";
import { synthesizeInWorker } from "@/lib/ttsWorker";

/** Synthesize speech to a WAV buffer with the configured (or given) Kokoro
 *  voice. Runs in a worker thread — ONNX inference must never block the main
 *  event loop. */
export async function synthesizeSpeech(text: string, voice?: string): Promise<Buffer> {
  const settingsVoice = (await getSettings()).ttsVoice;
  const requested = voice ?? settingsVoice;
  const chosen = KNOWN_VOICES.has(requested) ? requested : DEFAULT_VOICE;

  // Local CPU synthesis is near real-time — keep interactive requests short.
  return synthesizeInWorker(text.slice(0, 1000), chosen);
}
