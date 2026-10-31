import type { UIMessage } from "ai";
import { getChatModel } from "@/lib/ai";
import { createJarvisAgent, streamJarvisReply } from "@/lib/jarvis-agent";
import { getSettings } from "@/lib/settings";
import { saveChat } from "@/lib/chatStore";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    messages?: UIMessage[];
    visionCapable?: boolean;
  } | null;
  if (!body?.messages?.length) {
    return Response.json({ error: "messages are required" }, { status: 400 });
  }

  const settings = await getSettings();
  if (!settings.baseUrl || !settings.apiKey || !settings.model) {
    return Response.json(
      { error: "AI provider is not configured. Open Settings and add a base URL, API key and model." },
      { status: 400 },
    );
  }

  const messages = body.messages;
  const lastUserText = [...(messages.at(-1)?.parts ?? [])]
    .reverse()
    .find((p) => p.type === "text");

  let agent;
  try {
    agent = await createJarvisAgent(
      typeof lastUserText?.text === "string" ? lastUserText.text : undefined,
    );
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Model unavailable." },
      { status: 400 },
    );
  }

  const result = await streamJarvisReply(agent, messages);

  return result.toUIMessageStreamResponse({
    originalMessages: messages,
    generateMessageId: () => crypto.randomUUID(),
    onEnd: ({ messages: updated }) => {
      // Fire-and-forget persistence of the final UI messages.
      void saveChat(updated).catch(() => {});
    },
  });
}
