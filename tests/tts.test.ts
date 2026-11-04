import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/settings", () => ({
  getSettings: vi.fn(async () => ({ ttsVoice: "en-GB-RyanNeural" })),
}));

const ttsInstances: Array<{ setMetadata: ReturnType<typeof vi.fn>; toStream: ReturnType<typeof vi.fn>; close: ReturnType<typeof vi.fn> }> = [];
let streamError: Error | null = null;

vi.mock("msedge-tts", () => ({
  MsEdgeTTS: class {
    setMetadata = vi.fn(async () => undefined);
    toStream = vi.fn(() => {
      if (streamError) throw streamError;
      return { audioStream: [Buffer.from("MP3PART1"), Buffer.from("MP3PART2")] };
    });
    close = vi.fn();
    constructor() {
      ttsInstances.push(this as never);
    }
  },
  OUTPUT_FORMAT: { AUDIO_24KHZ_48KBITRATE_MONO_MP3: "audio-24khz-48kbitrate-mono-mp3" },
}));

import { synthesizeSpeech } from "@/lib/tts";

beforeEach(() => {
  ttsInstances.length = 0;
  streamError = null;
});

describe("tts synthesizer", () => {
  it("concatenates stream chunks into one MP3 buffer", async () => {
    const buf = await synthesizeSpeech("Good morning, sir.");
    expect(buf.toString()).toBe("MP3PART1MP3PART2");
  });

  it("uses the requested voice when it is a known one", async () => {
    await synthesizeSpeech("hello", "en-GB-SoniaNeural");
    expect(ttsInstances[0].setMetadata).toHaveBeenCalledWith("en-GB-SoniaNeural", expect.anything());
  });

  it("falls back to the JARVIS default voice for unknown voices", async () => {
    await synthesizeSpeech("hello", "voice-that-does-not-exist");
    expect(ttsInstances[0].setMetadata).toHaveBeenCalledWith("en-GB-RyanNeural", expect.anything());
  });

  it("truncates very long text before synthesis", async () => {
    await synthesizeSpeech("word ".repeat(2000));
    const text = ttsInstances[0].toStream.mock.calls[0][0] as string;
    expect(text.length).toBeLessThanOrEqual(4000);
  });

  it("propagates synthesis failures", async () => {
    streamError = new Error("network down");
    await expect(synthesizeSpeech("hello")).rejects.toThrow("network down");
  });
});
