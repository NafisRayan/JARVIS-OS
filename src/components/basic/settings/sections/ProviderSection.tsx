"use client";

import type { SettingsShape } from "./api";
import { Check, FieldInput, GhostBtn, Radio, Select, StackLabel } from "../fields";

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
      <StackLabel>
        Base URL
        <FieldInput value={s.baseUrl} onChange={(e) => patch({ baseUrl: e.target.value })} placeholder="https://api.openai.com/v1  ·  https://openrouter.ai/api/v1  ·  http://localhost:11434/v1" />
      </StackLabel>
      <StackLabel>
        API key
        <FieldInput type="password" value={s.apiKey} onChange={(e) => patch({ apiKey: e.target.value })} placeholder={s.apiKeySet ? "•••••••• saved — type to replace" : "sk-…"} autoComplete="off" />
      </StackLabel>
      <div className="flex flex-wrap items-center gap-2">
        <GhostBtn onClick={onFetchModels}>Fetch /models</GhostBtn>
        {s.model && <span className="text-xs text-accent">Current: {s.model}</span>}
      </div>
      {models.length > 0 ? (
        <StackLabel>
          Model
          <Select value={s.model} onChange={(e) => patch({ model: e.target.value })}>
            <option value="">— select a model —</option>
            {models.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </Select>
        </StackLabel>
      ) : (
        <StackLabel>
          Model ID (manual)
          <FieldInput value={s.model} onChange={(e) => patch({ model: e.target.value })} placeholder="gpt-4o-mini" />
        </StackLabel>
      )}
      <div className="flex flex-wrap gap-x-6 gap-y-2 pt-1">
        <Check label="Model can see images" className="text-xs" checked={s.visionCapable} onChange={(e) => patch({ visionCapable: e.target.checked })} />
        <Check label="Model supports tools" className="text-xs" checked={s.toolCapable} onChange={(e) => patch({ toolCapable: e.target.checked })} />
        <Check label="Allow code execution" className="text-xs" checked={s.codeExecution} onChange={(e) => patch({ codeExecution: e.target.checked })} />
      </div>
      <StackLabel>
        Location (city — used for weather and briefings)
        <FieldInput value={s.location} onChange={(e) => patch({ location: e.target.value })} placeholder="Dhaka" />
      </StackLabel>
      <StackLabel>
        Embeddings model (optional — enables semantic memory and document search;
        must exist on your provider, e.g. text-embedding-3-small. Blank = keyword search)
        <FieldInput value={s.embeddingsModel} onChange={(e) => patch({ embeddingsModel: e.target.value })} placeholder="text-embedding-3-small" />
      </StackLabel>
      <div className="space-y-2 rounded-xl border border-border p-3">
        <div className="text-xs font-medium text-muted">Image generation</div>
        <Radio label="Programmatic (built-in generative art — free, no model needed)" className="gap-3 text-xs" checked={s.imageMode === "programmatic"} onChange={() => patch({ imageMode: "programmatic" })} />
        <Radio label="Model (your provider's image endpoint)" className="gap-3 text-xs" checked={s.imageMode === "model"} onChange={() => patch({ imageMode: "model" })} />
        {s.imageMode === "model" && (
          <StackLabel>
            Image model (must exist on your provider)
            <FieldInput value={s.imageModel} onChange={(e) => patch({ imageModel: e.target.value })} placeholder="e.g. openai/gpt-image-1" />
          </StackLabel>
        )}
      </div>
      <div className="space-y-2 rounded-xl border border-border p-3">
        <div className="text-xs font-medium text-muted">
          Video generation (agent tool — uses your provider&apos;s OpenAI-compatible /videos endpoint, e.g. sora-2)
        </div>
        <StackLabel>
          Video model (blank = video generation disabled)
          <FieldInput value={s.videoModel} onChange={(e) => patch({ videoModel: e.target.value })} placeholder="e.g. sora-2" />
        </StackLabel>
      </div>
    </>
  );
}
