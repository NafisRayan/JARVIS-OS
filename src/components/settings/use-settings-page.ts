import { useState } from "react";
import { useSettingsForm } from "./use-settings-form";
import { useDocuments } from "./sections/DocumentsSection";
import { useGmail } from "./sections/GmailSection";
import { useModelLookup } from "./sections/ModelSections";
import { usePushKey } from "./sections/NotificationsSection";
import { useScheduledAgents } from "./sections/ScheduledAgentsSection";
import { useSkills } from "./sections/SkillsSection";
import { useUsage } from "./sections/UsageSection";

export type TopicId = "model" | "knowledge" | "channels" | "automation" | "system";

export const TOPICS: readonly { id: TopicId; label: string; blurb: string }[] = [
  { id: "model", label: "Model", blurb: "Provider, models, voice and generation context." },
  { id: "knowledge", label: "Knowledge", blurb: "What JARVIS can read, install and search." },
  { id: "channels", label: "Channels", blurb: "Other doors to JARVIS: email, Telegram and paired devices." },
  { id: "automation", label: "Automation", blurb: "Scheduled agents, push notifications and inbound webhooks." },
  { id: "system", label: "System", blurb: "Usage, backup, security, appearance, storage and diagnostics." },
];

/** The settings page's open topic, its sections' data, and drafts, which survive
 * switching topics. */
export function useSettingsPage(active: boolean) {
  const { values, status, retry, ...form } = useSettingsForm(active);
  const [topic, setTopic] = useState<TopicId>("model");
  const lookup = useModelLookup();
  const docs = useDocuments(active);
  const skills = useSkills(active);
  const gmail = useGmail(active);
  const agents = useScheduledAgents(active);
  const push = usePushKey(active);
  const usage = useUsage(active);

  /** Open a topic and re-fetch what it shows. */
  function pick(id: TopicId) {
    setTopic(id);
    form.refresh();
    const loads = {
      model: [],
      knowledge: [docs.reload, skills.reload],
      channels: [gmail.reload],
      automation: [agents.reload, push.reload],
      system: [usage.reload],
    }[id];
    for (const load of loads) void load();
  }

  return { status, retry, topic, pick, form: values ? { ...form, values } : null, lookup, docs, skills, gmail, agents, push, usage };
}

export type SettingsPage = ReturnType<typeof useSettingsPage>;
