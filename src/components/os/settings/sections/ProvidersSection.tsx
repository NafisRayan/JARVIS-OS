"use client";

import { Pencil, Plus, Trash2 } from "lucide-react";
import { PROVIDER_KINDS, PROVIDER_PRESETS, type ProviderKind } from "@/lib/provider-presets";
import { useProviderEditor, useProviders } from "@/components/chat/useProviders";
import { BareLabel } from "../../BareLabel";
import { Card, Check, Field, Hint, IconPill, List, Pill, Select, Status, TextInput } from "../fields";
import { Input } from "@/components/ui/input";

/** Provider profiles: list with an active radio, add/edit form. The kind
 * preset fills the base URL. Shared state lives in useProviders. */
export function ProvidersSection() {
  const api = useProviders();
  const ed = useProviderEditor(api);
  const d = ed.editing?.draft;
  const editingProfile = api.providers?.find((p) => p.id === ed.editing?.id);

  return (
    <Card title="Provider profiles">
      <Hint>
        Save several OpenAI-compatible endpoints and switch between them from the chat header. The active profile
        replaces the default provider below (base URL, key, models and capabilities).
      </Hint>

      {api.providers === null ? (
        <p className="mt-5 font-os-mono text-[11px] text-os-grey">LOADING…</p>
      ) : api.providers.length === 0 ? (
        <p className="mt-5 font-os-mono text-[11px] tracking-[0.05em] text-os-grey">NO PROFILES — USING THE DEFAULT PROVIDER</p>
      ) : (
        <List>
          {api.providers.map((p) => (
            <li key={p.id} className="flex items-center gap-3 border-b border-os-bright/[0.08] px-4 py-3 last:border-b-0">
              <BareLabel className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                <Input
                  variant="bare"
                  type="radio"
                  name="activeProvider"
                  checked={p.id === api.activeId}
                  onChange={() => void ed.activate(p)}
                  className="size-4 shrink-0 accent-white"
                />
                <span className="min-w-0">
                  <span className="block truncate text-[15px] font-medium">{p.name}</span>
                  <span className="block truncate font-os-mono text-[11px] text-os-grey-2">
                    {PROVIDER_PRESETS[p.kind].label} · {p.model || "no model"}
                    {p.visionCapable ? " · vision" : ""}
                    {p.toolCapable ? " · tools" : ""}
                  </span>
                </span>
              </BareLabel>
              <IconPill label={`Edit ${p.name}`} onClick={() => ed.startEdit(p)}>
                <Pencil aria-hidden className="size-3.5" />
              </IconPill>
              <IconPill label={`Delete ${p.name}`} onClick={() => void ed.remove(p)}>
                <Trash2 aria-hidden className="size-3.5" />
              </IconPill>
            </li>
          ))}
        </List>
      )}

      {!d && (
        <div className="mt-5">
          <Pill onClick={ed.startAdd}>
            <Plus aria-hidden className="size-3.5" /> ADD PROFILE
          </Pill>
        </div>
      )}

      {d && (
        <form
          className="mt-6 border-t border-os-hairline pt-5"
          onSubmit={(e) => {
            e.preventDefault();
            void ed.submit();
          }}
        >
          <Field label="Kind">
            <Select value={d.kind} onChange={(e) => ed.setKind(e.target.value as ProviderKind)}>
              {PROVIDER_KINDS.map((k) => (
                <option key={k} value={k}>
                  {PROVIDER_PRESETS[k].label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Name">
            <TextInput value={d.name} onChange={(e) => ed.set("name", e.target.value)} required maxLength={128} />
          </Field>
          <Field label="Base URL">
            <TextInput type="url" value={d.baseUrl} onChange={(e) => ed.set("baseUrl", e.target.value)} placeholder="https://…/v1" />
          </Field>
          <Field label={d.kind === "ollama" ? "API key (optional for Ollama)" : "API key"}>
            <TextInput
              type="password"
              value={d.apiKey}
              onChange={(e) => ed.set("apiKey", e.target.value)}
              placeholder={editingProfile?.apiKeySet ? "•••••••• SAVED — TYPE TO REPLACE" : "sk-…"}
            />
          </Field>
          <div className="mt-[18px] flex flex-wrap items-center gap-3">
            <Pill onClick={() => void ed.fetchModels()} disabled={ed.busy}>
              FETCH /MODELS
            </Pill>
          </div>
          {ed.models && ed.models.length > 0 && (
            <Field label="Pick a model">
              <Select value={ed.models.includes(d.model) ? d.model : ""} onChange={(e) => ed.set("model", e.target.value)}>
                <option value="">— select —</option>
                {ed.models.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <Field label="Chat model">
            <TextInput value={d.model} onChange={(e) => ed.set("model", e.target.value)} placeholder="provider/model-id" />
          </Field>
          <Field label="Embeddings model (blank = keyword search)">
            <TextInput value={d.embeddingsModel} onChange={(e) => ed.set("embeddingsModel", e.target.value)} placeholder="text-embedding-3-small" />
          </Field>
          <Field label="Image model">
            <TextInput value={d.imageModel} onChange={(e) => ed.set("imageModel", e.target.value)} placeholder="e.g. openai/gpt-image-1" />
          </Field>
          <Field label="Video model (blank = video generation disabled)">
            <TextInput value={d.videoModel} onChange={(e) => ed.set("videoModel", e.target.value)} placeholder="e.g. sora-2" />
          </Field>
          <Field label="Context window (tokens)">
            <TextInput
              type="number"
              min={512}
              step={1}
              value={d.contextWindow}
              onChange={(e) => ed.set("contextWindow", e.target.value)}
            />
          </Field>
          <div className="mt-6 flex flex-wrap gap-x-7 gap-y-3">
            <Check label="Can see images" checked={d.visionCapable} onChange={(e) => ed.set("visionCapable", e.target.checked)} />
            <Check label="Supports tools" checked={d.toolCapable} onChange={(e) => ed.set("toolCapable", e.target.checked)} />
            <Check label="Reasoning model" checked={d.reasoningCapable} onChange={(e) => ed.set("reasoningCapable", e.target.checked)} />
          </div>
          <div className="mt-6 flex flex-wrap gap-2">
            <Pill type="submit" variant="primary" disabled={ed.busy}>
              {ed.editing?.id === undefined ? "ADD PROFILE" : "SAVE PROFILE"}
            </Pill>
            <Pill onClick={ed.cancel}>CANCEL</Pill>
          </div>
        </form>
      )}

      <Status>{ed.status || api.error}</Status>
    </Card>
  );
}
