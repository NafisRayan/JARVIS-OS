"use client";

import { Pencil, Plus, Trash2 } from "lucide-react";
import { useProviderEditor, useProviders, type ProviderDraft } from "@/components/chat/useProviders";
import { CheckField, Field, Hint, IconButton, List, ListRow, RadioField, SectionCard, Status } from "@/components/shared/kit";
import { Option, SelectMenu } from "@/components/shared/select-menu";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RadioGroup } from "@/components/ui/radio-group";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { PROVIDER_KINDS, PROVIDER_PRESETS, type ProviderKind } from "@/lib/provider-presets";
import { SAVED_KEY } from "../api";

const TEXT_FIELDS: { key: "model" | "embeddingsModel" | "imageModel" | "videoModel"; label: string; placeholder: string }[] = [
  { key: "model", label: "Chat model", placeholder: "provider/model-id" },
  { key: "embeddingsModel", label: "Embeddings model (blank = keyword search)", placeholder: "text-embedding-3-small" },
  { key: "imageModel", label: "Image model", placeholder: "e.g. openai/gpt-image-1" },
  { key: "videoModel", label: "Video model (blank = video generation disabled)", placeholder: "e.g. sora-2" },
];

/** Add/edit form of one profile; the kind preset fills the base URL. */
function ProfileForm({ ed, d, keySaved }: { ed: ReturnType<typeof useProviderEditor>; d: ProviderDraft; keySaved: boolean }) {
  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void ed.submit();
      }}
    >
      <Separator />
      <Field label="Kind">
        {(id) => (
          <SelectMenu id={id} value={d.kind} onChange={(v) => ed.setKind(v as ProviderKind)} className="w-full">
            {PROVIDER_KINDS.map((k) => (
              <Option key={k} value={k}>
                {PROVIDER_PRESETS[k].label}
              </Option>
            ))}
          </SelectMenu>
        )}
      </Field>
      <Field label="Name">
        {(id) => <Input id={id} value={d.name} onChange={(e) => ed.set("name", e.target.value)} required maxLength={128} autoComplete="off" />}
      </Field>
      <Field label="Base URL">
        {(id) => (
          <Input id={id} type="url" value={d.baseUrl} onChange={(e) => ed.set("baseUrl", e.target.value)} placeholder="https://…/v1" autoComplete="off" />
        )}
      </Field>
      <Field label={d.kind === "ollama" ? "API key (optional for Ollama)" : "API key"}>
        {(id) => (
          <Input
            id={id}
            type="password"
            value={d.apiKey}
            onChange={(e) => ed.set("apiKey", e.target.value)}
            placeholder={keySaved ? SAVED_KEY : "sk-…"}
            autoComplete="off"
          />
        )}
      </Field>
      <Button variant="secondary" onClick={() => void ed.fetchModels()} disabled={ed.busy} className="justify-self-start">
        Fetch models
      </Button>
      {ed.models && ed.models.length > 0 && (
        <Field label="Pick a model">
          {(id) => (
            <SelectMenu id={id} value={ed.models?.includes(d.model) ? d.model : ""} onChange={(v) => ed.set("model", v)} className="w-full">
              {[
                <Option key="" value="">
                  — select —
                </Option>,
                ...(ed.models ?? []).map((m) => (
                  <Option key={m} value={m}>
                    {m}
                  </Option>
                )),
              ]}
            </SelectMenu>
          )}
        </Field>
      )}
      {TEXT_FIELDS.map((f) => (
        <Field key={f.key} label={f.label}>
          {(id) => <Input id={id} value={d[f.key]} onChange={(e) => ed.set(f.key, e.target.value)} placeholder={f.placeholder} autoComplete="off" />}
        </Field>
      ))}
      <Field label="Context window (tokens)">
        {(id) => (
          <Input id={id} type="number" min={512} step={1} value={d.contextWindow} onChange={(e) => ed.set("contextWindow", e.target.value)} />
        )}
      </Field>
      <div className="flex flex-wrap gap-x-6 gap-y-3">
        <CheckField label="Can see images" checked={d.visionCapable} onCheckedChange={(v) => ed.set("visionCapable", v)} />
        <CheckField label="Supports tools" checked={d.toolCapable} onCheckedChange={(v) => ed.set("toolCapable", v)} />
        <CheckField label="Reasoning model" checked={d.reasoningCapable} onCheckedChange={(v) => ed.set("reasoningCapable", v)} />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={ed.busy}>
          {ed.editing?.id === undefined ? "Add profile" : "Save profile"}
        </Button>
        <Button variant="ghost" onClick={ed.cancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/** Provider profiles: list with an active radio, add/edit form. Shared state
 * lives in useProviders. */
export function ProvidersSection() {
  const api = useProviders();
  const ed = useProviderEditor(api);
  const d = ed.editing?.draft;
  const { providers } = api;

  return (
    <SectionCard
      title="Provider profiles"
      description="Save several OpenAI-compatible endpoints and switch between them from the chat header. The active profile replaces the default provider below (base URL, key, models and capabilities)."
    >
      {providers === null ? (
        !api.error && <Skeleton role="status" aria-label="Loading profiles" className="h-9 w-full" />
      ) : providers.length === 0 ? (
        <Hint>No profiles yet — the default provider is in use.</Hint>
      ) : (
        <RadioGroup
          aria-label="Active provider"
          value={String(api.activeId ?? "")}
          onValueChange={(v) => {
            const p = providers.find((x) => String(x.id) === v);
            if (p) void ed.activate(p);
          }}
        >
          <List>
            {providers.map((p) => (
              <ListRow key={p.id}>
                <RadioField
                  value={String(p.id)}
                  className="flex-1"
                  label={
                    <span className="grid">
                      <span className="truncate">{p.name}</span>
                      <span className="truncate text-muted-foreground">
                        {PROVIDER_PRESETS[p.kind].label} · {p.model || "no model"}
                        {p.visionCapable ? " · vision" : ""}
                        {p.toolCapable ? " · tools" : ""}
                      </span>
                    </span>
                  }
                />
                <IconButton label={`Edit ${p.name}`} onClick={() => ed.startEdit(p)}>
                  <Pencil aria-hidden />
                </IconButton>
                <IconButton label={`Delete ${p.name}`} onClick={() => void ed.remove(p)}>
                  <Trash2 aria-hidden />
                </IconButton>
              </ListRow>
            ))}
          </List>
        </RadioGroup>
      )}
      {d ? (
        <ProfileForm ed={ed} d={d} keySaved={Boolean(providers?.find((p) => p.id === ed.editing?.id)?.apiKeySet)} />
      ) : (
        <Button variant="secondary" onClick={ed.startAdd} className="self-start">
          <Plus aria-hidden /> Add profile
        </Button>
      )}
      <Status>{ed.status || api.error}</Status>
    </SectionCard>
  );
}
