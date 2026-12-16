"use client";

import type { SettingsShape } from "./api";
import { btnGhost, inputCls, labelCls } from "../fields";

type Props = {
  s: SettingsShape;
  patch: (p: Partial<SettingsShape>) => void;
  models: string[];
  onFetchModels: () => void;
};

/** AI provider, model selection, capability flags, location/embeddings, image + video generation. */
export function ProviderSection({ s, patch, models, onFetchModels }: Props) {
  return (
    <>
      <h2 className="pt-2 text-sm font-medium text-foreground">Default provider (any OpenAI-compatible API)</h2>
      <p className="text-xs text-muted">Used while no provider profile exists.</p>
      <label className={labelCls}>
        Base URL
        <input value={s.baseUrl} onChange={(e) => patch({ baseUrl: e.target.value })} placeholder="https://api.openai.com/v1  ·  https://openrouter.ai/api/v1  ·  http://localhost:11434/v1" className={inputCls} />
      </label>
      <label className={labelCls}>
        API key
        <input type="password" value={s.apiKey} onChange={(e) => patch({ apiKey: e.target.value })} placeholder={s.apiKeySet ? "•••••••• saved — type to replace" : "sk-…"} autoComplete="off" className={inputCls} />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={onFetchModels} className={btnGhost}>
          Fetch /models
        </button>
        {s.model && <span className="text-xs text-accent">Current: {s.model}</span>}
      </div>
      {models.length > 0 ? (
        <label className={labelCls}>
          Model
          <select value={s.model} onChange={(e) => patch({ model: e.target.value })} className={inputCls}>
            <option value="">— select a model —</option>
            {models.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <label className={labelCls}>
          Model ID (manual)
          <input value={s.model} onChange={(e) => patch({ model: e.target.value })} placeholder="gpt-4o-mini" className={inputCls} />
        </label>
      )}
      <div className="flex flex-wrap gap-x-6 gap-y-2 pt-1">
        <label className="flex items-center gap-2 text-xs text-foreground">
          <input type="checkbox" checked={s.visionCapable} onChange={(e) => patch({ visionCapable: e.target.checked })} />
          Model can see images
        </label>
        <label className="flex items-center gap-2 text-xs text-foreground">
          <input type="checkbox" checked={s.toolCapable} onChange={(e) => patch({ toolCapable: e.target.checked })} />
          Model supports tools
        </label>
        <label className="flex items-center gap-2 text-xs text-foreground">
          <input type="checkbox" checked={s.codeExecution} onChange={(e) => patch({ codeExecution: e.target.checked })} />
          Allow code execution
        </label>
      </div>
      <label className={labelCls}>
        Location (city — used for weather and briefings)
        <input value={s.location} onChange={(e) => patch({ location: e.target.value })} placeholder="Dhaka" className={inputCls} />
      </label>
      <label className={labelCls}>
        Embeddings model (optional — enables semantic memory and document search;
        must exist on your provider, e.g. text-embedding-3-small. Blank = keyword search)
        <input value={s.embeddingsModel} onChange={(e) => patch({ embeddingsModel: e.target.value })} placeholder="text-embedding-3-small" className={inputCls} />
      </label>
      <div className="space-y-2 rounded-xl border border-border p-3">
        <div className="text-xs font-medium text-muted">Image generation</div>
        <label className="flex items-start gap-3 text-xs text-foreground">
          <input type="radio" className="mt-0.5" checked={s.imageMode === "programmatic"} onChange={() => patch({ imageMode: "programmatic" })} />
          Programmatic (built-in generative art — free, no model needed)
        </label>
        <label className="flex items-start gap-3 text-xs text-foreground">
          <input type="radio" className="mt-0.5" checked={s.imageMode === "model"} onChange={() => patch({ imageMode: "model" })} />
          Model (your provider&apos;s image endpoint)
        </label>
        {s.imageMode === "model" && (
          <label className={labelCls}>
            Image model (must exist on your provider)
            <input value={s.imageModel} onChange={(e) => patch({ imageModel: e.target.value })} placeholder="e.g. openai/gpt-image-1" className={inputCls} />
          </label>
        )}
      </div>
      <div className="space-y-2 rounded-xl border border-border p-3">
        <div className="text-xs font-medium text-muted">
          Video generation (agent tool — uses your provider&apos;s OpenAI-compatible /videos endpoint, e.g. sora-2)
        </div>
        <label className={labelCls}>
          Video model (blank = video generation disabled)
          <input value={s.videoModel} onChange={(e) => patch({ videoModel: e.target.value })} placeholder="e.g. sora-2" className={inputCls} />
        </label>
      </div>
    </>
  );
}
