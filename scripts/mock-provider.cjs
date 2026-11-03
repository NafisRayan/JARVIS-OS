// Minimal OpenAI-compatible mock provider (port 5175, model mock-1).
// Speaks the OpenAI wire format (/v1/models, /v1/chat/completions with SSE
// streaming + tool_calls), so it works with any OpenAI-compatible client,
// including the app's AI SDK provider. Run: node scripts/mock-provider.cjs
const http = require("http");
const PORT = 5175;

const MODELS = { object: "list", data: [{ id: "mock-1", object: "model", owned_by: "mock" }] };

const TOOL_REPLY = {
  id: "chatcmpl-1", object: "chat.completion.chunk", created: 1, model: "mock-1",
  choices: [{ index: 0, delta: { tool_calls: [{ index: 0, id: "call_1", type: "function", function: { name: "list_todos", arguments: "{}" } }] }, finish_reason: null }],
};
const FINAL_REPLY = "Sir, you have no pending tasks. All systems nominal.";

function sse(res, obj) { res.write(`data: ${JSON.stringify(obj)}\n\n`); }

const server = http.createServer((req, res) => {
  if (req.url === "/v1/models" || req.url === "/models") {
    res.setHeader("content-type", "application/json");
    return res.end(JSON.stringify(MODELS));
  }
  if (req.url === "/v1/chat/completions" || req.url === "/chat/completions") {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const reqJson = JSON.parse(body || "{}");
      const msgs = reqJson.messages || [];
      const hasToolResult = msgs.some((m) => m.role === "tool");
      if (reqJson.stream !== true) {
        // Non-streaming completion (generateText) — plain JSON response.
        res.setHeader("content-type", "application/json");
        return res.end(JSON.stringify({
          id: "chatcmpl-np", object: "chat.completion", created: 1, model: "mock-1",
          choices: [{ index: 0, message: { role: "assistant", content: "Good morning, sir. Your schedule is clear, no todos are open, and the top headline is peace of mind: all systems nominal." }, finish_reason: "stop" }],
          usage: { prompt_tokens: 10, completion_tokens: 20, total_tokens: 30 },
        }));
      }
      res.setHeader("content-type", "text/event-stream");
      if (!hasToolResult) {
        // First turn: request the tool call
        sse(res, TOOL_REPLY);
        sse(res, { id: "chatcmpl-0", object: "chat.completion.chunk", created: 1, model: "mock-1", choices: [{ index: 0, delta: {}, finish_reason: "tool_calls" }] });
        res.write("data: [DONE]\n\n");
      } else {
        // After tool result: final text answer
        for (const word of FINAL_REPLY.split(" ")) {
          sse(res, { id: "chatcmpl-2", object: "chat.completion.chunk", created: 1, model: "mock-1", choices: [{ index: 0, delta: { content: word + " " }, finish_reason: null }] });
        }
        sse(res, { id: "chatcmpl-2", object: "chat.completion.chunk", created: 1, model: "mock-1", choices: [{ index: 0, delta: {}, finish_reason: "stop" }] });
        res.write("data: [DONE]\n\n");
      }
      res.end();
    });
    return;
  }
  res.statusCode = 404;
  res.end("not found");
});

server.listen(PORT, () => console.log(`mock provider on :${PORT}`));
