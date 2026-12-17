import { requireSession, unauthorized } from "@/lib/route-auth";
import { synthesizeSpeech } from "@/lib/tts";

export async function POST(request: Request) {
  if (!(await requireSession())) return unauthorized();
  const body = (await request.json().catch(() => null)) as {
    text?: string;
    voice?: string;
  } | null;
  const text = body?.text?.trim();
  if (!text) return Response.json({ error: "text is required" }, { status: 400 });

  try {
    const audio = await synthesizeSpeech(text, body?.voice);
    return new Response(new Uint8Array(audio), {
      headers: {
        "Content-Type": "audio/wav",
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
