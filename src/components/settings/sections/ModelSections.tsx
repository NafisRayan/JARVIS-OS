"use client";

import { useState, type ComponentProps } from "react";
import { Check } from "lucide-react";
import { Field, Hint, RadioField, SectionCard, Status, SwitchField } from "@/components/shared/kit";
import { Option, SelectMenu } from "@/components/shared/select-menu";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Input } from "@/components/ui/input";
import { RadioGroup } from "@/components/ui/radio-group";
import { DEFAULT_VOICE, VOICE_OPTIONS } from "@/lib/voices";
import { JSON_HEADERS, SAVED_KEY, readJson } from "../api";
import type { SettingsForm, SettingsValues } from "../use-settings-form";

type SecretKey = "apiKey" | "sttApiKey";

type TextKey = Exclude<{
  [K in keyof SettingsValues]-?: SettingsValues[K] extends string ? (string extends SettingsValues[K] ? K : never) : never;
}[keyof SettingsValues], SecretKey | "searchApiKey">;

type Props = { form: SettingsForm };

/** Labelled text input bound to one autosaved setting. */
function TextSetting({
  form,
  name,
  label,
  hint,
  ...props
}: Props & { name: TextKey; label: string; hint?: string } & Omit<ComponentProps<typeof Input>, "form" | "name" | "id" | "value" | "onChange">) {
  return (
    <Field label={label} hint={hint}>
      {(id) => <Input id={id} autoComplete="off" value={form.values[name]} onChange={(e) => form.set(name, e.target.value)} {...props} />}
    </Field>
  );
}

/** Key field. Saves when you leave it or press Enter, then clears: stored keys
 * are never sent back to the browser. */
function SecretSetting({ form, name, label, hint, placeholder }: Props & { name: SecretKey; label: string; hint?: string; placeholder: string }) {
  return (
    <Field label={label} hint={hint}>
      {(id) => (
        <Input
          id={id}
          type="password"
          autoComplete="off"
          value={form.values[name]}
          placeholder={form.values[`${name}Set`] ? SAVED_KEY : placeholder}
          onChange={(e) => form.typeSecret(name, e.target.value)}
          onBlur={() => void form.saveSecret(name)}
          onKeyDown={(e) => e.key === "Enter" && void form.saveSecret(name)}
        />
      )}
    </Field>
  );
}

/** Models listed by the last lookup, and that lookup's status. Held by the
 * view, so switching topics keeps the list. */
export function useModelLookup() {
  const [models, setModels] = useState<string[] | null>(null);
  const [status, setStatus] = useState("");
  const [fetching, setFetching] = useState(false);

  async function fetchModels({ baseUrl, apiKey }: SettingsValues) {
    setFetching(true);
    setStatus("");
    try {
      const res = await fetch("/api/models", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ baseUrl, apiKey }) });
      const body = await readJson<{ models?: string[]; error?: string }>(res);
      if (res.ok && body?.models) {
        setModels(body.models);
        setStatus(`${body.models.length} models found`);
      } else {
        setModels(null);
        setStatus(body?.error ?? "Failed to list models — you can type the model ID manually");
      }
    } catch {
      setStatus("Could not reach the server");
    } finally {
      setFetching(false);
    }
  }

  return { models, status, setStatus, fetching, fetchModels };
}

/** The legacy provider: base URL, key, model and capability flags. */
export function DefaultProviderSection({ form, lookup }: Props & { lookup: ReturnType<typeof useModelLookup> }) {
  const { values, set } = form;

  // Saved through the settings autosave, not PATCH /api/models: that route
  // edits the ACTIVE provider, which is a profile once any exist.
  function pickModel(m: string) {
    set("model", m);
    lookup.setStatus(`Model set: ${m}`);
  }

  return (
    <SectionCard title="Default provider" description="Any OpenAI-compatible API. Used while no provider profile exists.">
      <TextSetting form={form} name="baseUrl" label="Base URL" type="url" placeholder="https://openrouter.ai/api/v1" />
      <SecretSetting form={form} name="apiKey" label="API key" placeholder="sk-…" />
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="secondary" onClick={() => void lookup.fetchModels(values)} disabled={lookup.fetching}>
          {lookup.fetching ? "Fetching…" : "Fetch models"}
        </Button>
        <Hint className="min-w-0 break-all">Current: {values.model || "none"}</Hint>
      </div>
      <Status>{lookup.status}</Status>
      {lookup.models && (
        <Command
          label="Search models"
          // Plain substring match: fuzzy scoring reorders model IDs.
          filter={(value, search) => (value.toLowerCase().includes(search.trim().toLowerCase()) ? 1 : 0)}
          className="h-auto border"
        >
          <CommandInput placeholder="Search models…" />
          <CommandList>
            <CommandEmpty>No models match.</CommandEmpty>
            {lookup.models.map((m) => (
              <CommandItem key={m} value={m} onSelect={() => pickModel(m)}>
                <span className="min-w-0 flex-1 break-all">{m}</span>
                {m === values.model && <Check aria-label="Selected" />}
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      )}
      <TextSetting form={form} name="model" label="Model ID (manual)" placeholder="provider/model-id" />
      <SwitchField label="Model can see images" checked={values.visionCapable} onCheckedChange={(v) => set("visionCapable", v)} />
      <SwitchField label="Model supports tools" checked={values.toolCapable} onCheckedChange={(v) => set("toolCapable", v)} />
      <SwitchField label="Allow code execution" checked={values.codeExecution} onCheckedChange={(v) => set("codeExecution", v)} />
    </SectionCard>
  );
}

export function ImageVideoSection({ form }: Props) {
  const { values, set } = form;
  return (
    <SectionCard title="Image & video" description="Video generation is an agent tool: it uses your provider's OpenAI-compatible /videos endpoint.">
      <RadioGroup
        aria-label="Image mode"
        value={values.imageMode === "model" ? "model" : "programmatic"}
        onValueChange={(v) => set("imageMode", v === "model" ? "model" : "programmatic")}
      >
        <RadioField value="programmatic" label="Programmatic (built-in generative art — free, no model needed)" />
        <RadioField value="model" label="Model (your provider's image endpoint)" />
      </RadioGroup>
      <TextSetting
        form={form}
        name="imageModel"
        label="Image model"
        hint="Must exist on your provider."
        placeholder="e.g. openai/gpt-image-1"
        disabled={values.imageMode !== "model"}
      />
      <TextSetting form={form} name="videoModel" label="Video model" hint="Blank = video generation disabled." placeholder="e.g. sora-2" />
    </SectionCard>
  );
}

export function VoiceSection({ form }: Props) {
  const { values, set } = form;
  return (
    <SectionCard title="Voice">
      <Field label="Voice" hint="Kokoro neural voices, free.">
        {(id) => (
          <SelectMenu
            id={id}
            value={VOICE_OPTIONS.some((v) => v.value === values.ttsVoice) ? values.ttsVoice : DEFAULT_VOICE}
            onChange={(v) => set("ttsVoice", v)}
            className="w-full"
          >
            {VOICE_OPTIONS.map((v) => (
              <Option key={v.value} value={v.value}>
                {`${v.name} — ${v.desc}`}
              </Option>
            ))}
          </SelectMenu>
        )}
      </Field>
      <SecretSetting
        form={form}
        name="sttApiKey"
        label="Speech-to-text API key"
        hint="Groq — free at console.groq.com. Enables instant voice transcription in browsers where native speech is blocked."
        placeholder="gsk_…"
      />
    </SectionCard>
  );
}

export function ContextSection({ form }: Props) {
  return (
    <SectionCard title="Context" description="Where JARVIS is and how it looks things up.">
      <TextSetting form={form} name="location" label="Location" hint="City — powers weather and briefings." placeholder="Dhaka" />
      <TextSetting
        form={form}
        name="embeddingsModel"
        label="Embeddings model"
        hint="Optional: enables semantic memory and document search. Must exist on your provider; blank = keyword search."
        placeholder="text-embedding-3-small"
      />
    </SectionCard>
  );
}

const STT_LANGUAGES: Array<[string, string]> = [
  ["en", "English"], ["bn", "Bangla"], ["hi", "Hindi"], ["ur", "Urdu"], ["ar", "Arabic"], ["es", "Spanish"],
  ["fr", "French"], ["de", "German"], ["it", "Italian"], ["pt", "Portuguese"], ["ru", "Russian"], ["ja", "Japanese"],
  ["ko", "Korean"], ["zh", "Chinese"], ["tr", "Turkish"], ["id", "Indonesian"],
];

function remember(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* ignore */
  }
}

export function VoiceInputSection({ form: { values, patch } }: Props) {
  return (
    <SectionCard title="Voice input" description="On-device Whisper runs in your browser. Larger models are more accurate but slower to load.">
      <Field label="Whisper model">
        {(id) => (
          <SelectMenu id={id} value={values.sttModel} onChange={(v) => void patch({ sttModel: v as SettingsValues["sttModel"] })} className="w-full">
            <Option value="whisper-tiny">Tiny (~40 MB, fastest)</Option>
            <Option value="whisper-base">Base (~75 MB)</Option>
            <Option value="whisper-small">Small (~250 MB, most accurate)</Option>
          </SelectMenu>
        )}
      </Field>
      <Field label="Language">
        {(id) => (
          <SelectMenu
            id={id}
            value={values.sttLanguage}
            onChange={(v) => {
              remember("jarvis-stt-language", v);
              void patch({ sttLanguage: v });
            }}
            className="w-full"
          >
            {STT_LANGUAGES.map(([v, l]) => (
              <Option key={v} value={v}>
                {l}
              </Option>
            ))}
          </SelectMenu>
        )}
      </Field>
      <Field label="Mic mode">
        {(id) => (
          <SelectMenu
            id={id}
            value={values.micMode}
            onChange={(v) => {
              remember("jarvis-mic-mode", v);
              void patch({ micMode: v as SettingsValues["micMode"] });
            }}
            className="w-full"
          >
            <Option value="hold">Hold to talk</Option>
            <Option value="tap">Tap to start / stop</Option>
            <Option value="auto">Auto — stops when you go quiet</Option>
            <Option value="handsfree">Hands-free — reopens after each reply</Option>
          </SelectMenu>
        )}
      </Field>
    </SectionCard>
  );
}

export function ImageStudioSection({ form: { values, patch } }: Props) {
  return (
    <SectionCard title="Image studio">
      <SwitchField
        label="Enhance prompts"
        hint="Rewrites short ideas into detailed prompts (model mode)."
        checked={values.imageEnhance}
        onCheckedChange={(v) => void patch({ imageEnhance: v })}
      />
      <SwitchField
        label="Content safety filter"
        hint="Blocks harmful image requests."
        checked={values.imageSafety}
        onCheckedChange={(v) => void patch({ imageSafety: v })}
      />
    </SectionCard>
  );
}
