import { Worker } from "node:worker_threads";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const WORKER_PATH = process.env.TTS_WORKER_PATH
  ? pathToFileURL(process.env.TTS_WORKER_PATH)
  : pathToFileURL(join(process.cwd(), "src", "lib", "tts-worker.mjs"));

/** Live worker + pending request map. A dead worker resets both so the next
 *  call respawns fresh (model-load failures are never memoized). */
let worker: Worker | null = null;
let nextId = 0;
const pending = new Map<number, { resolve: (buf: Buffer) => void; reject: (err: Error) => void }>();

function killWorker(): void {
  worker?.terminate().catch(() => {});
  worker = null;
  for (const p of pending.values()) p.reject(new Error("TTS worker crashed"));
  pending.clear();
}

function getWorker(): Worker {
  if (worker) return worker;
  const w = new Worker(WORKER_PATH);
  w.on("message", (msg: { id: number; wav?: ArrayBuffer; error?: string }) => {
    const p = pending.get(msg.id);
    if (!p) return;
    pending.delete(msg.id);
    if (msg.error) p.reject(new Error(msg.error));
    else p.resolve(Buffer.from(msg.wav!));
  });
  w.on("error", (err: unknown) => {
    // Surface the real error to in-flight requests, then respawn on next use.
    const reason = err instanceof Error ? err : new Error("TTS worker crashed");
    for (const p of pending.values()) p.reject(reason);
    pending.clear();
    worker?.terminate().catch(() => {});
    worker = null;
  });
  w.on("exit", () => {
    if (worker === w) killWorker();
  });
  worker = w;
  return w;
}

/** Synthesize in the worker thread; rejects on synthesis failure. The next
 *  call after a crash respawns the worker (retryable). */
export function synthesizeInWorker(text: string, voice: string): Promise<Buffer> {
  const { promise, resolve, reject } = Promise.withResolvers<Buffer>();
  const w = getWorker();
  const id = ++nextId;
  pending.set(id, { resolve, reject });
  w.postMessage({ id, text, voice });
  return promise;
}
