import { getSettings } from "@/lib/settings";

/* Server-side speech-to-text via Groq (free tier, whisper-large-v3-turbo).
 * FAR faster than on-device Whisper (~300ms vs ~10s) when the browser's
 * native Web Speech API is unavailable or blocked. */
export async function POST(request: Request) {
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

  const form = await request.formData();
  const audio = form.get("audio");
  if (!(audio instanceof File) || audio.size === 0) {
    return Response.json({ error: "No audio provided." }, { status: 400 });
  }
  if (audio.size > 20 * 1024 * 1024) {
    return Response.json({ error: "Recording too large (max 20 MB)." }, { status: 413 });
  }

  const upstream = new FormData();
  upstream.set("file", audio, "recording.webm");
  upstream.set("model", "whisper-large-v3-turbo");
  upstream.set("response_format", "json");
  upstream.set("temperature", "0");

  try {
    const res = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}` },
      body: upstream,
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      return Response.json(
        { error: `Transcription failed: ${res.status} ${detail.slice(0, 200)}` },
        { status: 502 },
      );
    }
    const data = (await res.json()) as { text?: string };
    return Response.json({ text: (data.text ?? "").trim() });
  } catch (err) {
    return Response.json(
      { error: `Transcription request failed: ${err instanceof Error ? err.message : "unknown"}` },
      { status: 502 },
    );
  }
}
