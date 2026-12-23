import { Field, SectionCard } from "@/components/shared/kit";
import { Option, SelectMenu } from "@/components/shared/select-menu";
import { LANGUAGES, useT } from "@/lib/i18n";
import type { SettingsForm, SettingsValues } from "../use-settings-form";

/** Theme + UI language; the events apply them to the running app at once. */
export function AppearanceSection({ form: { values, patch } }: { form: SettingsForm }) {
  const t = useT();
  return (
    <SectionCard title={t("settings.appearance")} description={t("settings.appearanceHint")}>
      <Field label={t("settings.theme")}>
        {(id) => (
          <SelectMenu
            id={id}
            value={values.theme}
            onChange={(v) => {
              void patch({ theme: v as SettingsValues["theme"] });
              window.dispatchEvent(new CustomEvent("jarvis:theme", { detail: v }));
            }}
            className="w-full"
          >
            <Option value="dark">{t("theme.dark")}</Option>
            <Option value="light">{t("theme.light")}</Option>
            <Option value="system">{t("theme.system")}</Option>
          </SelectMenu>
        )}
      </Field>
      <Field label={t("settings.language")}>
        {(id) => (
          <SelectMenu
            id={id}
            value={values.uiLanguage}
            onChange={(v) => {
              void patch({ uiLanguage: v });
              window.dispatchEvent(new CustomEvent("jarvis:lang", { detail: v }));
            }}
            className="w-full"
          >
            {LANGUAGES.map((l) => (
              <Option key={l.code} value={l.code}>
                {l.native}
              </Option>
            ))}
          </SelectMenu>
        )}
      </Field>
    </SectionCard>
  );
}
