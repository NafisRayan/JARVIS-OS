import { Field, Notice, SectionCard } from "@/components/shared/kit";
import { Textarea } from "@/components/ui/textarea";
import type { SettingsForm } from "../use-settings-form";

/** RSS feeds used by the news tool / briefings. */
export function FeedsSection({ form: { feeds } }: { form: SettingsForm }) {
  return (
    <SectionCard title="News feeds" description="RSS / Atom URLs, one per line. Used for headlines and briefings.">
      <Field label="Feed URLs" hint="Saves when you leave the field.">
        {(id) => (
          <Textarea
            id={id}
            value={feeds.text}
            onChange={(e) => feeds.onChange(e.target.value)}
            onBlur={() => void feeds.onBlur()}
            rows={8}
            autoComplete="off"
            spellCheck={false}
            placeholder="https://feeds.bbci.co.uk/news/world/rss.xml"
            className="break-all"
          />
        )}
      </Field>
      {feeds.error && <Notice>{feeds.error}</Notice>}
    </SectionCard>
  );
}
