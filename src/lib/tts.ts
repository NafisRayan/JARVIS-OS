import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";
import { getSettings } from "@/lib/settings";
import { DEFAULT_VOICE, KNOWN_VOICES } from "@/lib/voices";

/** Synthesize speech to an MP3 buffer with the configured (or given) Edge voice. */
export async function synthesizeSpeech(text: string, voice?: string): Promise<Buffer> {
  const settingsVoice = (await getSettings()).ttsVoice;
  const requested = voice ?? settingsVoice;
  const chosen = KNOWN_VOICES.has(requested) ? requested : DEFAULT_VOICE;

  const tts = new MsEdgeTTS({ enableLogger: false });
  await tts.setMetadata(chosen, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
  const { audioStream } = tts.toStream(text.slice(0, 4000));
  const chunks: Buffer[] = [];
  for await (const chunk of audioStream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array));
  }
  tts.close();
  return Buffer.concat(chunks);
}
