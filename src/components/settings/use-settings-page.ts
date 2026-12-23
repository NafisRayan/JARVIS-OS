import { useState } from "react";
import type { NavTopic } from "@/components/shared/topic-nav";
import { useSettingsForm } from "./use-settings-form";
import { useDocuments } from "./sections/DocumentsSection";
import { useGmail } from "./sections/GmailSection";
import { useModelLookup } from "./sections/ModelSections";
import { usePushKey } from "./sections/NotificationsSection";
import { useScheduledAgents } from "./sections/ScheduledAgentsSection";
import { useSkills } from "./sections/SkillsSection";
import { useUsage } from "./sections/UsageSection";

export type TopicId = "model" | "knowledge" | "channels" | "automation" | "system";

/** Everything both settings views share: the open topic, the data behind the
 * topic dots, and drafts, which survive switching topics. */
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

  const docCount = docs.data?.length ?? 0;
  const skillCount = skills.data?.skills.length ?? 0;
  const agentCount = agents.data?.length ?? 0;
  const gmailOn = gmail.connection === "connected";
  const gmailOff = gmail.connection === "disconnected" || gmail.connection === "unconfigured";
  const telegramOn = Boolean(values?.telegramConfigured);
  const totals = usage.data?.totals;

  const topics: (NavTopic<TopicId> & { blurb: string })[] = [
    {
      id: "model",
      label: "Model",
      sub: values ? values.model || "no model set" : "…",
      dot: values ? (values.model ? "ok" : "warn") : null,
      blurb: "Provider, models, voice and generation context.",
    },
    {
      id: "knowledge",
      label: "Knowledge",
      sub: `${docCount} docs · ${skillCount} skills`,
      dot: docCount > 0 || skillCount > 0 ? "ok" : null,
      blurb: "What JARVIS can read, install and search.",
    },
    {
      id: "channels",
      label: "Channels",
      sub: gmailOn && telegramOn ? "Gmail + Telegram" : gmailOn ? "Gmail connected" : telegramOn ? "Telegram ready" : "Gmail, Telegram, devices",
      dot: gmailOn || telegramOn ? "ok" : gmailOff ? "warn" : null,
      blurb: "Other doors to JARVIS: email, Telegram and paired devices.",
    },
    {
      id: "automation",
      label: "Automation",
      sub: `${agentCount} agents · ${push.publicKey ? "push ready" : "webhooks"}`,
      dot: agentCount > 0 || push.publicKey ? "ok" : null,
      blurb: "Scheduled agents, push notifications and inbound webhooks.",
    },
    {
      id: "system",
      label: "System",
      sub: totals ? `${totals.requests ?? 0} calls / 30d` : "backup, security, theme",
      dot: null,
      blurb: "Usage, backup, security, appearance, storage and diagnostics.",
    },
  ];

  return { status, retry, topic, topics, pick, form: values ? { ...form, values } : null, lookup, docs, skills, gmail, agents, push, usage };
}

export type SettingsPage = ReturnType<typeof useSettingsPage>;
