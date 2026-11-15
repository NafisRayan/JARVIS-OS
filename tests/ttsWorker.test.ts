import { EventEmitter } from "node:events";
import { beforeEach, describe, expect, it, vi } from "vitest";

/* Fake Worker: answers postMessage either with a crash (error event) or a
 * wav message, letting us drive the client's respawn logic deterministically. */
class FakeWorker extends EventEmitter {
  sent: Array<{ id: number; text: string; voice: string }> = [];
  failOnce = false;
  postMessage(msg: { id: number; text: string; voice: string }) {
    this.sent.push(msg);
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
});
