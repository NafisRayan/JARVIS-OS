import { KokoroTTS } from "kokoro-js";
import { getSettings } from "@/lib/settings";
import { DEFAULT_VOICE, KNOWN_VOICES } from "@/lib/voices";

const MODEL_ID = "onnx-community/Kokoro-82M-v1.0-ONNX";

/** Lazily-loaded singleton — the 82M ONNX model downloads on first use.
 *  A failed load resets the slot so the next call retries instead of
 *  memoizing the rejection forever. */
let instance: Promise<KokoroTTS> | null = null;
function getTTS(): Promise<KokoroTTS> {
  instance ??= KokoroTTS.from_pretrained(MODEL_ID, { dtype: "q8", device: "cpu" }).catch((err) => {
    instance = null;
    throw err;
  });
  return instance;
}

/** Synthesize speech to a WAV buffer with the configured (or given) Kokoro voice. */
export async function synthesizeSpeech(text: string, voice?: string): Promise<Buffer> {
  const settingsVoice = (await getSettings()).ttsVoice;
  const requested = voice ?? settingsVoice;
  const chosen = KNOWN_VOICES.has(requested) ? requested : DEFAULT_VOICE;

  const tts = await getTTS();
  // Local CPU synthesis is near real-time — keep interactive requests short.
  const audio = await tts.generate(text.slice(0, 1000), { voice: chosen } as Parameters<KokoroTTS["generate"]>[1]);
  return Buffer.from(audio.toWav());
}
