"use client";

import { useState } from "react";
import { Field, SectionCard } from "@/components/shared/kit";
import { Option, SelectMenu } from "@/components/shared/select-menu";
import { Input } from "@/components/ui/input";
import { SAVED_KEY } from "../api";
import type { SettingsForm, SettingsValues } from "../use-settings-form";

/** Web search provider; the key is saved on blur. */
export function SearchSection({ form: { values, patch } }: { form: SettingsForm }) {
  const [key, setKey] = useState("");
  return (
    <SectionCard title="Web search" description="DuckDuckGo needs no key, but it often blocks automated searches; JARVIS then tries Bing and Marginalia. Brave or Tavily with your own API key work reliably.">
      <Field label="Provider">
        {(id) => (
          <SelectMenu
            id={id}
            value={values.searchProvider}
            onChange={(v) => void patch({ searchProvider: v as SettingsValues["searchProvider"] })}
            className="w-full"
          >
            <Option value="ddg">DuckDuckGo (free)</Option>
            <Option value="brave">Brave Search API</Option>
            <Option value="tavily">Tavily</Option>
          </SelectMenu>
        )}
      </Field>
      {values.searchProvider !== "ddg" && (
        <Field label="API key">
          {(id) => (
            <Input
              id={id}
              type="password"
              autoComplete="off"
              value={key}
              placeholder={values.searchApiKeySet ? SAVED_KEY : "Paste key"}
              onChange={(e) => setKey(e.target.value)}
              onBlur={() => {
                if (key) void patch({ searchApiKey: key }).then((ok) => ok && setKey(""));
              }}
            />
          )}
        </Field>
      )}
    </SectionCard>
  );
}
