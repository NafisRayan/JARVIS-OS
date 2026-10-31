import { desc } from "drizzle-orm";
import { db } from "@/db";
import { messages as messagesTable } from "@/db/schema";
import { getSettings } from "@/lib/settings";
import { runAgent } from "@/lib/agent/run";
import type { ChatMessage } from "@/lib/openai";

const HISTORY_LIMIT = 30;

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    text?: string;
    imageB64?: string;
  } | null;
  const text = body?.text?.trim();
  if (!text) {
    return Response.json({ error: "text is required" }, { status: 400 });
  }

  const settings = await getSettings();
  if (!settings.baseUrl || !settings.apiKey || !settings.model) {
    return Response.json(
      { error: "AI provider is not configured. Open Settings and add a base URL, API key and model." },
      { status: 400 },
    );
  }

  const historyRows = await db
    .select()
    .from(messagesTable)
    .orderBy(desc(messagesTable.id))
    .limit(HISTORY_LIMIT);

  const history: ChatMessage[] = historyRows
    .reverse()
    .map((row) => ({ role: row.role, content: row.content }));

  let userMessage: ChatMessage;
  if (body?.imageB64 && settings.visionCapable) {
    userMessage = {
      role: "user",
      content: [
        { type: "text", text },
        { type: "image_url", image_url: { url: body.imageB64 } },
      ],
    };
  } else {
    userMessage = { role: "user", content: text };
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (obj: unknown) =>
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`));
      try {
        for await (const event of runAgent(settings, history, userMessage)) {
          if (event.type === "delta") send({ delta: event.text });
          else if (event.type === "tool") send({ tool: event.name });
          else if (event.type === "quiz") send({ quiz: event.quiz });
          else if (event.type === "error") send({ error: event.message });
          else if (event.type === "done") {
            await db.insert(messagesTable).values({ role: "user", content: text });
            await db.insert(messagesTable).values({
              role: "assistant",
              content: event.fullText || "(no reply)",
            });
            send({ done: true });
          }
        }
      } catch (err) {
        send({ error: err instanceof Error ? err.message : "Provider request failed" });
        send({ done: true });
      } finally {
        controller.enqueue(encoder.encode("data: [DONE]\n\n"));
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
