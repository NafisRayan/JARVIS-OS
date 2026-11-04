import { beforeEach, describe, expect, it, vi } from "vitest";

const ttsInstances: Array<{ setMetadata: ReturnType<typeof vi.fn>; toStream: ReturnType<typeof vi.fn>; close: ReturnType<typeof vi.fn> }> = [];
let streamError: Error | null = null;

vi.mock("@/lib/settings", () => ({
  getSettings: vi.fn(async () => ({ ttsVoice: "en-GB-RyanNeural" })),
}));

vi.mock("msedge-tts", () => ({
  MsEdgeTTS: class {
    setMetadata = vi.fn(async () => undefined);
    toStream = vi.fn(() => {
      if (streamError) throw streamError;
      return { audioStream: [Buffer.from("A"), Buffer.from("B")] };
    });
    close = vi.fn();
    constructor() {
      ttsInstances.push(this as never);
    }
  },
  OUTPUT_FORMAT: { AUDIO_24KHZ_48KBITRATE_MONO_MP3: "x" },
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
  ttsInstances.length = 0;
  streamError = null;
});

describe("POST /api/tts", () => {
  it("returns audio/mpeg bytes", async () => {
    const res = await POST(ttsRequest({ text: "Hello, sir." }));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("audio/mpeg");
    const buf = Buffer.from(await res.arrayBuffer());
    expect(buf.toString()).toBe("AB");
  });

  it("requires text", async () => {
    const res = await POST(ttsRequest({}));
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error?: string };
    expect(body.error).toContain("text is required");
  });

  it("accepts a per-request voice override", async () => {
    await POST(ttsRequest({ text: "hi", voice: "en-GB-SoniaNeural" }));
    expect(ttsInstances[0].setMetadata).toHaveBeenCalledWith("en-GB-SoniaNeural", expect.anything());
  });

  it("maps synthesis failures to a 502 with the error message", async () => {
    streamError = new Error("network down");
    const res = await POST(ttsRequest({ text: "hi" }));
    expect(res.status).toBe(502);
    const body = (await res.json()) as { error?: string };
    expect(body.error).toBe("network down");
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
