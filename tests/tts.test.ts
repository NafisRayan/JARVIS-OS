import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/settings", () => ({
  getSettings: vi.fn(async () => ({ ttsVoice: "bm_daniel" })),
}));

const generateMock = vi.fn(async (_text: string, _opts: { voice: string }) => ({ toWav: () => new ArrayBuffer(8) }));
let generateError: Error | null = null;
let loadFailures = 0;

vi.mock("kokoro-js", () => ({
  KokoroTTS: {
    from_pretrained: vi.fn(async () => {
      if (loadFailures > 0) {
        loadFailures -= 1;
        throw new Error("hub unreachable");
      }
      return {
        generate: (text: string, opts: { voice: string }) => {
          if (generateError) throw generateError;
          return generateMock(text, opts);
        },
      };
    }),
  },
}));

import { synthesizeSpeech } from "@/lib/tts";

beforeEach(() => {
  generateMock.mockClear().mockImplementation(async () => ({ toWav: () => new ArrayBuffer(8) }));
  generateError = null;
  loadFailures = 0;
});

describe("tts synthesizer", () => {
  it("returns a WAV buffer from Kokoro", async () => {
    const buf = await synthesizeSpeech("Good morning, sir.");
    expect(buf).toBeInstanceOf(Buffer);
    expect(buf.byteLength).toBe(8);
  });

  it("uses the requested voice when it is a known one", async () => {
    await synthesizeSpeech("hello", "bf_emma");
    expect(generateMock).toHaveBeenCalledWith("hello", { voice: "bf_emma" });
  });

  it("falls back to the JARVIS default voice for unknown voices", async () => {
    await synthesizeSpeech("hello", "voice-that-does-not-exist");
    expect(generateMock).toHaveBeenCalledWith("hello", { voice: "bm_daniel" });
  });

  it("truncates very long text before synthesis", async () => {
    await synthesizeSpeech("word ".repeat(2000));
    const text = generateMock.mock.calls[0][0] as string;
    expect(text.length).toBeLessThanOrEqual(1000);
  });

  it("retries the model load after a previous failure", async () => {
    loadFailures = 1;
    // Dynamic import is intentional: resetModules + re-import gives a fresh
    // module registry so the singleton isn't memoized from earlier tests.
    vi.resetModules();
    const fresh = await import("@/lib/tts");
    await expect(fresh.synthesizeSpeech("hello")).rejects.toThrow("hub unreachable");
    const buf = await fresh.synthesizeSpeech("hello");
    expect(buf).toBeInstanceOf(Buffer);
  });

  it("propagates synthesis failures", async () => {
    generateError = new Error("model load failed");
    await expect(synthesizeSpeech("hello")).rejects.toThrow("model load failed");
  });
});
