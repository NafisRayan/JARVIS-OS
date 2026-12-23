"use client";

import { PROVIDER_KINDS, PROVIDER_PRESETS, type ProviderKind } from "@/lib/provider-presets";
import { useProviderEditor, useProviders } from "@/components/chat/useProviders";
import { Check, Field, FieldLabel, List, Pill, Select, Status, TextInput } from "../fields";
import { Input } from "@/components/ui/input";

/** Provider profiles (os ProvidersSection parity): list with an active radio,
 * add/edit form; the kind preset fills the base URL. */
export function ProvidersSection() {
  const api = useProviders();
  const ed = useProviderEditor(api);
  const d = ed.editing?.draft;
  const editingProfile = api.providers?.find((p) => p.id === ed.editing?.id);

  return (
    <>
      <h2 className="text-sm font-medium text-foreground">Provider profiles</h2>
      <p className="text-xs text-muted">
        Save several OpenAI-compatible endpoints and switch between them from the chat header. The active profile
        replaces the default provider below (base URL, key, models and capabilities).
      </p>

      {api.providers === null ? (
        <p className="text-xs text-muted">Loading…</p>
      ) : api.providers.length === 0 ? (
        <p className="text-xs text-muted">No profiles yet — the default provider is in use.</p>
      ) : (
        <List className="mt-0">
          {api.providers.map((p) => (
            <li key={p.id} className="flex items-center gap-3 border-b border-border px-3 py-2.5 last:border-b-0">
              <FieldLabel className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                <Input
                  variant="bare"
                  type="radio"
                  name="activeProvider"
                  checked={p.id === api.activeId}
                  onChange={() => void ed.activate(p)}
                  className="size-4 shrink-0 accent-accent-deep"
                />
                <span className="min-w-0">
                  <span className="block truncate text-sm text-foreground">{p.name}</span>
                  <span className="block truncate text-xs text-muted">
                    {PROVIDER_PRESETS[p.kind].label} · {p.model || "no model"}
                    {p.visionCapable ? " · vision" : ""}
                    {p.toolCapable ? " · tools" : ""}
                  </span>
                </span>
              </FieldLabel>
              <Pill onClick={() => ed.startEdit(p)} aria-label={`Edit ${p.name}`}>
                Edit
              </Pill>
              <Pill onClick={() => void ed.remove(p)} aria-label={`Delete ${p.name}`}>
                Delete
              </Pill>
            </li>
          ))}
        </List>
      )}

      {!d && (
        <div>
          <Pill onClick={ed.startAdd}>+ Add profile</Pill>
        </div>
      )}

      {d && (
        <form
          className="space-y-3 rounded-xl border border-border p-3"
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
              placeholder={editingProfile?.apiKeySet ? "•••••••• saved — type to replace" : "sk-…"}
            />
          </Field>
          <div>
            <Pill onClick={() => void ed.fetchModels()} disabled={ed.busy}>
              Fetch /models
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
          <div className="flex flex-wrap gap-x-6 gap-y-2 pt-1">
            <Check label="Can see images" checked={d.visionCapable} onChange={(e) => ed.set("visionCapable", e.target.checked)} />
            <Check label="Supports tools" checked={d.toolCapable} onChange={(e) => ed.set("toolCapable", e.target.checked)} />
            <Check label="Reasoning model" checked={d.reasoningCapable} onChange={(e) => ed.set("reasoningCapable", e.target.checked)} />
          </div>
          <div className="flex flex-wrap gap-2">
            <Pill type="submit" variant="primary" disabled={ed.busy}>
              {ed.editing?.id === undefined ? "Add profile" : "Save profile"}
            </Pill>
            <Pill onClick={ed.cancel}>Cancel</Pill>
          </div>
        </form>
      )}

      <Status>{ed.status || api.error}</Status>
    </>
  );
}
