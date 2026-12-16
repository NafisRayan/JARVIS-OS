/* On-device speech-to-text worker (open-source Whisper via transformers.js).
 * Loaded as a module worker; downloads the model from the HF CDN on first use
 * and caches it in the browser. No API keys, no server.
 * Messages: { type: "warmup" | "transcribe", audio?, model?, language? }
 * model: "whisper-tiny" | "whisper-base" | "whisper-small" (Settings → Voice input). */

const MODELS = {
  "whisper-tiny": "Xenova/whisper-tiny",
  "whisper-base": "Xenova/whisper-base",
  "whisper-small": "Xenova/whisper-small",
};

let pipe = null;
let pipeModel = null;
let lib = null;

async function getPipe(model) {
  const id = MODELS[model] || MODELS["whisper-base"];
  if (pipe && pipeModel === id) return pipe;
  if (!lib) {
    lib = await import("https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.3.1");
    lib.env.allowLocalModels = false;
  }
  self.postMessage({ type: "loading" });
  pipe = await lib.pipeline("automatic-speech-recognition", id, {
    dtype: "q8",
    device: "wasm",
  });
  pipeModel = id;
  return pipe;
}

self.onmessage = async (e) => {
  const { type, audio, model, language } = e.data || {};
  try {
    if (type === "warmup") {
      await getPipe(model);
      self.postMessage({ type: "ready" });
      return;
    }
    if (type === "transcribe") {
      const p = await getPipe(model);
      // English-only shortcut keeps the old behaviour; other languages are
      // passed explicitly so multilingual Whisper doesn't guess.
      const opts = language && language !== "en" ? { language, task: "transcribe" } : {};
      const out = await p(audio, opts);
      self.postMessage({ type: "result", text: (out && out.text ? out.text : "").trim() });
      return;
    }
  } catch (err) {
    self.postMessage({ type: "error", message: (err && err.message) || String(err) });
  }
};
