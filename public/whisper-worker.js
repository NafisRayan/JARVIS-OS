/* On-device speech-to-text worker (open-source Whisper via transformers.js).
 * Loaded as a module worker; downloads the model from the HF CDN on first use
 * and caches it in the browser. No API keys, no server. */

let pipe = null;
let lib = null;

async function getPipe() {
  if (pipe) return pipe;
  if (!lib) {
    lib = await import("https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.3.1");
    lib.env.allowLocalModels = false;
  }
  self.postMessage({ type: "loading" });
  pipe = await lib.pipeline("automatic-speech-recognition", "Xenova/whisper-base", {
    dtype: "q8",
    device: "wasm",
  });
  return pipe;
}

self.onmessage = async (e) => {
  const { type, audio } = e.data || {};
  try {
    if (type === "warmup") {
      await getPipe();
      self.postMessage({ type: "ready" });
      return;
    }
    if (type === "transcribe") {
      const p = await getPipe();
      const out = await p(audio);
      self.postMessage({ type: "result", text: (out && out.text ? out.text : "").trim() });
      return;
    }
  } catch (err) {
    self.postMessage({ type: "error", message: (err && err.message) || String(err) });
  }
};
