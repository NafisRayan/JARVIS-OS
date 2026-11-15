// Plain-JS Node worker thread: owns the Kokoro model so ONNX inference never
// blocks the Next server's event loop (a 1000-char synthesis used to freeze
// every route for ~40s). Not bundled — resolved from disk at runtime, which
// works because kokoro-js is in serverExternalPackages (real node_modules).
import { KokoroTTS } from "kokoro-js";
import { parentPort } from "node:worker_threads";

let ready = null; // Promise<KokoroTTS>
function getTTS() {
  ready ??= KokoroTTS.from_pretrained("onnx-community/Kokoro-82M-v1.0-ONNX", {
    dtype: "q8",
    device: "cpu",
  });
  return ready;
}

parentPort?.on("message", async ({ id, text, voice }) => {
  try {
    const tts = await getTTS();
    const audio = await tts.generate(text, { voice });
    const wav = audio.toWav(); // ArrayBuffer
    parentPort.postMessage({ id, wav }, [wav]);
  } catch (err) {
    // A failed model load must not poison the cached promise.
    ready = null;
    parentPort.postMessage({ id, error: err?.message ?? "TTS worker failed" });
  }
});
