import { describe, expect, it } from "vitest";
import { streamChat, type ChatMessage } from "@/lib/openai";

function sseResponse(chunks: string[]): Response {
  const body = new ReadableStream({
    start(controller) {
      const enc = new TextEncoder();
      for (const c of chunks) controller.enqueue(enc.encode(c));
      controller.close();
    },
  });
  return new Response(body, { status: 200 });
}

describe("streamChat tool-call parsing", () => {
  it("yields tool calls even when [DONE] terminates the stream", async () => {
    const original = globalThis.fetch;
    globalThis.fetch = (async () =>
      sseResponse([
        'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"call_1","function":{"name":"list_todos","arguments":""}}]}}]}\n\n',
        'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"arguments":"{}"}}]}}]}\n\n',
        "data: [DONE]\n\n",
      ])) as typeof fetch;
    try {
      const gen = streamChat({
        baseUrl: "http://mock",
        apiKey: "k",
        model: "m",
        messages: [{ role: "user", content: "hi" }] as ChatMessage[],
      });
      let toolCalls: unknown[] | undefined;
      for await (const chunk of gen) {
        if (chunk.toolCalls) toolCalls = chunk.toolCalls;
      }
      expect(toolCalls).toHaveLength(1);
      const call = toolCalls![0] as { id: string; function: { name: string; arguments: string } };
      expect(call.id).toBe("call_1");
      expect(call.function.name).toBe("list_todos");
      expect(call.function.arguments).toBe("{}");
    } finally {
      globalThis.fetch = original;
    }
  });

  it("yields text deltas", async () => {
    const original = globalThis.fetch;
    globalThis.fetch = (async () =>
      sseResponse([
        'data: {"choices":[{"delta":{"content":"Hel"}}]}\n\n',
        'data: {"choices":[{"delta":{"content":"lo"}}]}\n\n',
        "data: [DONE]\n\n",
      ])) as typeof fetch;
    try {
      let text = "";
      for await (const chunk of streamChat({
        baseUrl: "http://mock",
        apiKey: "k",
        model: "m",
        messages: [{ role: "user", content: "hi" }],
      })) {
        if (chunk.delta) text += chunk.delta;
      }
      expect(text).toBe("Hello");
    } finally {
      globalThis.fetch = original;
    }
  });
});
