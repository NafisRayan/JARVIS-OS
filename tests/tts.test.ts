import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/settings", () => ({
  getSettings: vi.fn(async () => ({ ttsVoice: "bm_daniel" })),
}));

const workerMock = vi.fn<(text: string, voice: string) => Promise<Buffer>>(async () => Buffer.alloc(8));
let workerError: Error | null = null;

vi.mock("@/lib/ttsWorker", () => ({
  synthesizeInWorker: (text: string, voice: string) => {
    if (workerError) throw workerError;
    return workerMock(text, voice);
  },
}));

import { synthesizeSpeech } from "@/lib/tts";

beforeEach(() => {
  workerMock.mockClear().mockImplementation(async () => Buffer.alloc(8));
  workerError = null;
});

describe("tts synthesizer", () => {
  it("returns a WAV buffer from the worker", async () => {
    const buf = await synthesizeSpeech("Good morning, sir.");
    expect(buf).toBeInstanceOf(Buffer);
    expect(buf.byteLength).toBe(8);
  });

  it("uses the requested voice when it is a known one", async () => {
    await synthesizeSpeech("hello", "bf_emma");
    expect(workerMock).toHaveBeenCalledWith("hello", "bf_emma");
  });

  it("falls back to the JARVIS default voice for unknown voices", async () => {
    await synthesizeSpeech("hello", "voice-that-does-not-exist");
    expect(workerMock).toHaveBeenCalledWith("hello", "bm_daniel");
  });

  it("truncates very long text before synthesis", async () => {
    await synthesizeSpeech("word ".repeat(2000));
    const text = workerMock.mock.calls[0][0] as string;
    expect(text.length).toBeLessThanOrEqual(1000);
  });

  it("propagates synthesis failures", async () => {
    workerError = new Error("model load failed");
    await expect(synthesizeSpeech("hello")).rejects.toThrow("model load failed");
  });
});
