import { requireSession, unauthorized } from "@/lib/route-auth";
import { generateText } from "ai";
import { getChatModel } from "@/lib/ai";

/* Suggests 3 short follow-up questions for the assistant's latest reply,
 * mirroring the reference's suggested-replies feature. */
export async function POST(request: Request) {
  if (!(await requireSession())) return unauthorized();
  const body = (await request.json().catch(() => null)) as { reply?: string } | null;
  const reply = body?.reply?.trim();
  if (!reply) {
    return Response.json({ error: "reply is required" }, { status: 400 });
  }

  try {
    const model = await getChatModel();
    const build = () =>
      generateText({
        model,
        system:
          "Suggest 3 short, natural follow-up questions the user might ask next about the assistant's latest reply. " +
          "Reply with ONLY the 3 suggestions, one per line, no numbering, quotes or bullets, at most 6 words each.",
        prompt: reply.slice(0, 2000),
        // reasoning-style models spend these tokens thinking before any visible
        // text; 120 left nothing for the actual suggestions
        maxOutputTokens: 600,
      });
    // free models occasionally return empty visible text; retry once
    let text = (await build()).text.trim();
    if (!text) text = (await build()).text.trim();
    const suggestions = text
      .split("\n")
      .map((l) => l.replace(/^[\s\-*\d.]+/, "").trim())
      .filter((l) => l.length > 0 && l.length <= 80)
      .slice(0, 3);
    return Response.json({ suggestions });
  } catch {
    // Suggestions are optional sugar; never break the chat flow over them.
    return Response.json({ suggestions: [] });
  }
}
