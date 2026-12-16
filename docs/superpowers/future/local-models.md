# Future Improvement: Local / On-Device Models

**Status:** Deferred (2026-12-14). Not part of the active OGAM parity plan (`docs/superpowers/plans/2026-12-14-ogam-parity.md`). Revisit once the cloud-provider feature set is at parity.

**Why deferred:** The owner is not concerned with local model setup right now. JARVIS keeps using remote OpenAI-compatible providers. Provider profiles (active plan, Task 1.1) already allow pointing a profile at a local server by hand, so nothing here blocks the active plan.

**What OGAM does that this covers:** llama.cpp/LiteRT inference on the phone, Whisper/Qwen3-ASR on device, Core ML/QNN/MNN/sd.cpp diffusion, Wan 2.2 video packs, model catalog and download manager, RAM residency, NPU/GPU backends, engine packs, MTP heads, KV session cache.

## Machine facts (2026-12-14)

- Installed: Docker 28.5, Node 26.13, Python 3.13, bun 1.3.
- Not installed: Ollama binary, Android SDK/Java/adb, NVIDIA/CUDA tooling. No GPU detected.
- So the local tier would be Docker CPU (or a LAN box) and in-browser WebGPU/WASM.

## Candidate work (drafted, ready to promote into a plan)

### L1: Docker local stack + health
- `docker/compose.local-ai.yml`: `ollama/ollama` (port 11434, volume `ollama:/root/.ollama`). Optional `images` profile: `localai/localai` CPU for `/v1/images/generations`. First, check that a CPU diffusion backend is viable; expect minutes per image.
- `checkProviderHealth(p): Promise<{ ok; latencyMs; error? }>`: `GET ${baseUrl}/models`, 3 s timeout. Show a health dot per profile.
- Self-hosted production needs `JARVIS_ALLOW_PRIVATE_URLS=1` (safe-fetch escape hatch).

### L2: LAN discovery
- `discoverProviders()`: probe localhost and the server's own RFC1918 /24 on ports 11434 (Ollama `/api/tags`), 1234 (LM Studio `/v1/models`) and 8080 (LocalAI). 400 ms per probe, concurrency 32. Requires a session. Never probe public IPs.
- Add a "Scan network" button in Providers settings. Adding a found server takes one click.

### L3: Ollama model manager
- `src/lib/ollama.ts`: `listLocal`, `listRunning` (`/api/ps`), `pullModel(name, onProgress, signal)` (NDJSON progress, resumable), `deleteModel`, `unloadModel` (`keep_alive: 0`).
- Accept `hf.co/<user>/<repo>:<quant>` refs. These act as HF GGUF import.
- UI: installed list (size, quant, loaded badge, Eject, Delete), and a pull bar that keeps working after you leave the page.

### L4: Catalog and device-fit picks
- `scoreFit(modelBytes, ramBytes)`: 1.0 at 40 % of RAM, ×0.2 penalty above 75 %, 0 above 95 % (the OGAM formula).
- `pickTiers()` returns Fast/Balanced/Best. RAM comes from `os.totalmem()` for the server tier and `navigator.deviceMemory` for the in-tab tier.
- HF search: `GET https://huggingface.co/api/models?search=<q>&filter=gguf&sort=downloads&limit=20` through `safeFetch`.

### L5: In-tab offline LLM
- `@mlc-ai/web-llm` (WebGPU), or `wllama` (WASM fallback). The choice is open.
- A custom AI SDK `ChatTransport` (`node_modules/ai/docs/04-ai-sdk-ui/21-transport.mdx`) streams from a Web Worker.
- Offline-only tools: calculator, datetime.
- When `/api/chat` is unreachable and a model is cached, offer "Continue offline".

### L6: Offline voice
- Client-side `kokoro-js` in a worker when `navigator.onLine === false`. Whisper already runs in the tab.
- Add a Whisper model-size picker for local STT, if not already shipped by the active plan.

### L7: Local media generation
- Images: LocalAI or sd.cpp server through the existing provider `/images/generations` path. This needs a GPU to be practical.
- Video: Wan 2.2 TI2V. Not feasible without a GPU; keep the provider `/videos` path.

### Won't do even later (native phone only)
- NPU/QNN/Hexagon/Metal backend placement, engine packs, MTP speculative heads, LiteRT-LM, KV session store. Ollama or llama.cpp server handle backends and KV internally.

## Open questions for when this is picked up
1. Is GPU hardware available (local, or a LAN box)? This decides whether image/video generation is viable.
2. Which in-tab runtime: web-llm (WebGPU, faster) or wllama (works everywhere)?
3. Should the Android app run models natively? That needs Android SDK + Java and a Capacitor plugin around llama.cpp.
