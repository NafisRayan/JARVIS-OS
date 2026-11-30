import { EventEmitter } from "node:events";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

/* Fake Worker: answers postMessage either with a crash (error event) or a
 * wav message, letting us drive the client's respawn logic deterministically. */
class FakeWorker extends EventEmitter {
  sent: Array<{ id: number; text: string; voice: string }> = [];
  failOnce = false;
  hang = false;
  postMessage(msg: { id: number; text: string; voice: string }) {
    this.sent.push(msg);
    if (this.hang) return; // simulate a stalled worker: never replies
    const id = msg.id;
    setImmediate(() => {
      if (this.failOnce) {
        this.failOnce = false;
        this.emit("error", new Error("worker died"));
      } else {
        this.emit("message", { id, wav: new Uint8Array([1, 2, 3]).buffer });
      }
    });
  }
  terminate = vi.fn(async () => undefined);
}

let constructed = 0;
let fake = new FakeWorker();

vi.mock("node:worker_threads", () => ({
  Worker: class {
    constructor() {
      constructed += 1;
      return fake;
    }
  },
}));

// Dynamic import is intentional: the client caches its worker in module
// state — each test needs a fresh module registry.
async function freshClient() {
  vi.resetModules();
  return await import("@/lib/ttsWorker");
}

beforeEach(() => {
  fake = new FakeWorker();
  constructed = 0;
});

describe("ttsWorker client", () => {
  it("resolves the wav buffer from the worker", async () => {
    const mod = await freshClient();
    const buf = await mod.synthesizeInWorker("hi", "bm_daniel");
    expect([...buf]).toEqual([1, 2, 3]);
    expect(fake.sent[0]).toMatchObject({ text: "hi", voice: "bm_daniel" });
  });

  it("respawns after a worker crash instead of failing forever", async () => {
    const mod = await freshClient();
    fake.failOnce = true;
    await expect(mod.synthesizeInWorker("hi", "bm_daniel")).rejects.toThrow("worker died");
    const second = await mod.synthesizeInWorker("hi again", "bm_daniel");
    expect([...second]).toEqual([1, 2, 3]);
      // Second request went through a NEW worker instance (first one crashed).
    expect(constructed).toBe(2);
  });

  it("rejects and recycles a silently hung worker after the timeout", async () => {
    vi.useFakeTimers();
    try {
      const mod = await freshClient();
      fake.hang = true;
      const pending = mod.synthesizeInWorker("hi", "bm_daniel");
      const assertion = expect(pending).rejects.toThrow("timed out");
      await vi.advanceTimersByTimeAsync(60_000);
      await assertion;
      expect(fake.terminate).toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("ships the real worker script at the production-resolved path", () => {
    // The client loads this file from disk at runtime; if it ever moves or is
    // excluded from the repo/build, every TTS call fails at first use.
    const workerPath = process.env.TTS_WORKER_PATH ?? join(process.cwd(), "src", "lib", "tts-worker.mjs");
    expect(existsSync(workerPath), `${workerPath} must exist`).toBe(true);
  });
});
