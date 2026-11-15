import { Worker } from "node:worker_threads";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

// Escape hatch for tests; production always uses the repo-relative script.
// Ships in standalone builds via outputFileTracingIncludes in next.config.
const WORKER_PATH = process.env.TTS_WORKER_PATH
  ? pathToFileURL(process.env.TTS_WORKER_PATH)
  : pathToFileURL(join(process.cwd(), "src", "lib", "tts-worker.mjs"));

/** A silent worker (model download stall, ONNX hang) must not hold requests
 *  open forever — reject and recycle the worker after this long. */
const REQUEST_TIMEOUT_MS = 60_000;

/** Live worker + pending request map. A dead worker resets both so the next
 *  call respawns fresh (model-load failures are never memoized). */
let worker: Worker | null = null;
let nextId = 0;
const pending = new Map<
  number,
  { resolve: (buf: Buffer) => void; reject: (err: Error) => void; timer: NodeJS.Timeout }
>();

function killWorker(): void {
  worker?.terminate().catch(() => {});
  worker = null;
  for (const p of pending.values()) {
    clearTimeout(p.timer);
    p.reject(new Error("TTS worker crashed"));
  }
  pending.clear();
}

function getWorker(): Worker {
  if (worker) return worker;
  const w = new Worker(WORKER_PATH);
  w.on("message", (msg: { id: number; wav?: ArrayBuffer; error?: string }) => {
    const p = pending.get(msg.id);
    if (!p) return;
    pending.delete(msg.id);
    clearTimeout(p.timer);
    if (msg.error) p.reject(new Error(msg.error));
    else p.resolve(Buffer.from(msg.wav!));
  });
  w.on("error", (err: unknown) => {
    // Surface the real error to in-flight requests, then respawn on next use.
    const reason = err instanceof Error ? err : new Error("TTS worker crashed");
    for (const p of pending.values()) {
      clearTimeout(p.timer);
      p.reject(reason);
    }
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

/** Synthesize in the worker thread; rejects on synthesis failure or timeout.
 *  The next call after a crash respawns the worker (retryable). */
export function synthesizeInWorker(text: string, voice: string): Promise<Buffer> {
  const { promise, resolve, reject } = Promise.withResolvers<Buffer>();
  const w = getWorker();
  const id = ++nextId;
  const timer = setTimeout(() => {
    if (!pending.delete(id)) return;
    reject(new Error(`TTS worker timed out after ${REQUEST_TIMEOUT_MS}ms`));
    // The worker is stuck mid-inference — recycling is the only recovery.
    killWorker();
  }, REQUEST_TIMEOUT_MS);
  // Node keeps the process alive for the timeout unless we let it go.
  timer.unref?.();
  pending.set(id, { resolve, reject, timer });
  w.postMessage({ id, text, voice });
  return promise;
}
