import { beforeEach, describe, expect, it, vi } from "vitest";

const generateMock = vi.fn(async (_text: string, _opts: { voice: string }) => ({ toWav: () => new Uint8Array([1, 2]).buffer }));
let generateError: Error | null = null;

vi.mock("@/lib/settings", () => ({
  getSettings: vi.fn(async () => ({ ttsVoice: "bm_daniel" })),
}));

vi.mock("kokoro-js", () => ({
  KokoroTTS: {
    from_pretrained: vi.fn(async () => ({
      generate: (text: string, opts: { voice: string }) => {
        if (generateError) throw generateError;
        return generateMock(text, opts);
      },
    })),
  },
}));

import { POST } from "@/app/api/tts/route";

function ttsRequest(body: unknown) {
  return new Request("http://localhost:3000/api/tts", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  generateMock.mockClear().mockImplementation(async () => ({ toWav: () => new Uint8Array([1, 2]).buffer }));
  generateError = null;
});

describe("POST /api/tts", () => {
  it("returns audio/wav bytes", async () => {
    const res = await POST(ttsRequest({ text: "Hello, sir." }));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("audio/wav");
    const buf = Buffer.from(await res.arrayBuffer());
    expect([...buf]).toEqual([1, 2]);
  });

  it("requires text", async () => {
    const res = await POST(ttsRequest({}));
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error?: string };
    expect(body.error).toContain("text is required");
  });

  it("accepts a per-request voice override", async () => {
    await POST(ttsRequest({ text: "hi", voice: "bf_emma" }));
    expect(generateMock).toHaveBeenCalledWith("hi", { voice: "bf_emma" });
  });

  it("maps synthesis failures to a 502 with the error message", async () => {
    generateError = new Error("model load failed");
    const res = await POST(ttsRequest({ text: "hi" }));
    expect(res.status).toBe(502);
    const body = (await res.json()) as { error?: string };
    expect(body.error).toBe("model load failed");
  });

  it("accepts invalid JSON bodies as missing text", async () => {
    const req = new Request("http://localhost:3000/api/tts", {
      method: "POST",
      body: "not-json{",
      headers: { "content-type": "application/json" },
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });
});
