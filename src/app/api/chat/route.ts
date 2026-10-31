import { streamText, convertToModelMessages, stepCountIs, type UIMessage } from "ai";
import { getChatModel } from "@/lib/ai";
import { createJarvisTools } from "@/lib/chat-tools";
import { buildSystemPrompt } from "@/lib/agent/prompt";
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

  let model;
  try {
    model = await getChatModel();
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Model unavailable." },
      { status: 400 },
    );
  }

  const messages = body.messages;
  const tools = settings.toolCapable ? createJarvisTools() : undefined;

  // Some models write quizzes as plain text instead of calling the tool.
  // When the user clearly asks for a quiz, force the tool call so the
  // interactive widget is guaranteed.
  const lastUserText = [...(messages.at(-1)?.parts ?? [])]
    .reverse()
    .find((p) => p.type === "text");
  const quizIntent =
    tools !== undefined &&
    typeof lastUserText?.text === "string" &&
    /quiz/i.test(lastUserText.text);

  const result = streamText({
    model,
    system: buildSystemPrompt({
      toolCapable: settings.toolCapable,
      visionCapable: body.visionCapable ?? settings.visionCapable,
      now: new Date(),
    }),
    messages: await convertToModelMessages(messages),
    ...(tools ? { tools } : {}),
    ...(tools && quizIntent ? { toolChoice: { type: "tool" as const, toolName: "make_quiz" } } : {}),
    stopWhen: stepCountIs(6),
  });

  return result.toUIMessageStreamResponse({
    originalMessages: messages,
    generateMessageId: () => crypto.randomUUID(),
    onEnd: ({ messages: updated }) => {
      // Fire-and-forget persistence of the final UI messages.
      void saveChat(updated).catch(() => {});
    },
  });
}
