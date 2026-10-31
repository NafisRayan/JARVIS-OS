import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";
import { getSettings } from "@/lib/settings";
import { DEFAULT_VOICE, KNOWN_VOICES } from "@/lib/voices";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    text?: string;
    voice?: string;
  } | null;
  const text = body?.text?.trim();
  if (!text) return Response.json({ error: "text is required" }, { status: 400 });

  const settingsVoice = (await getSettings()).ttsVoice;
  const requested = body?.voice ?? settingsVoice;
  const voice = KNOWN_VOICES.has(requested) ? requested : DEFAULT_VOICE;

  try {
    const tts = new MsEdgeTTS({ enableLogger: false });
    await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const { audioStream } = tts.toStream(text.slice(0, 4000));
    const chunks: Buffer[] = [];
    for await (const chunk of audioStream) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array));
    }
    tts.close();
    return new Response(Buffer.concat(chunks), {
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "TTS failed" },
      { status: 502 },
    );
  }
}
