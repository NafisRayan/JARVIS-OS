import { requireSession, unauthorized } from "@/lib/route-auth";
import { transcribe } from "ai";
import { createGroq } from "@ai-sdk/groq";
import { getSettings } from "@/lib/settings";

/* Server-side speech-to-text via Groq (free tier, whisper-large-v3-turbo)
 * using the AI SDK transcribe API. FAR faster than on-device Whisper
 * (~300ms vs ~10s) when the browser's native Web Speech API is unavailable. */
export async function POST(request: Request) {
  if (!(await requireSession())) return unauthorized();
  const settings = await getSettings();
  const key = settings.sttApiKey;
  if (!key) {
    return Response.json(
      { error: "No speech-to-text key configured. Add a free Groq API key in Settings." },
      { status: 400 },
    );
  }

  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.includes("multipart/form-data")) {
    return Response.json({ error: "Expected multipart/form-data audio upload." }, { status: 400 });
  }

  // Reject oversized uploads before buffering them (multipart overhead is
  // small; the exact File.size check below stays as enforcement).
  if (Number(request.headers.get("content-length") ?? 0) > 21 * 1024 * 1024) {
    return Response.json({ error: "Recording too large (max 20 MB)." }, { status: 413 });
  }

  const form = await request.formData();
  const audio = form.get("audio");
  if (!(audio instanceof File) || audio.size === 0) {
    return Response.json({ error: "No audio provided." }, { status: 400 });
  }
  if (audio.size > 20 * 1024 * 1024) {
    return Response.json({ error: "Recording too large (max 20 MB)." }, { status: 413 });
  }

  try {
    const groq = createGroq({ apiKey: key });
    const { text } = await transcribe({
      model: groq.transcription("whisper-large-v3-turbo"),
      audio: Buffer.from(await audio.arrayBuffer()),
    });
    return Response.json({ text: text.trim() });
  } catch (err) {
    return Response.json(
      { error: `Transcription failed: ${err instanceof Error ? err.message : "unknown"}` },
      { status: 502 },
    );
  }
}
