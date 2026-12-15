import { count } from "drizzle-orm";
import { db } from "@/db";
import { devices, gmailTokens, memories, projects, pushSubscriptions } from "@/db/schema";
import { getActiveProvider, isProviderConfigured } from "@/lib/providers";
import { getSettings } from "@/lib/settings";

/* Onboarding (OGAM checklist + auto setup): what's done is derived from the
 * DB, so the checklist never drifts from reality. */

export type ChecklistItem = { id: string; label: string; done: boolean };

/** Feature picks → settings they switch on ("What you use"). */
export const PICK_EFFECTS: Record<string, Record<string, unknown>> = {
  voice: { micMode: "auto" },
  research: {},
  images: { imageEnhance: true, imageSafety: true },
  writing: {},
  email: {},
  code: { codeExecution: true },
};

export function settingsForPicks(picks: string[]): Record<string, unknown> {
  return Object.assign({ featurePicks: picks.filter((p) => p in PICK_EFFECTS) }, ...picks.map((p) => PICK_EFFECTS[p] ?? {}));
}

async function n(table: unknown): Promise<number> {
  try {
    const rows = (await db.select({ c: count() }).from(table as typeof memories)) as Array<{ c: number }>;
    return Number(rows[0]?.c ?? 0);
  } catch {
    return 0;
  }
}

export async function getSetupState() {
  const [provider, settings] = await Promise.all([getActiveProvider(), getSettings()]);
  const [mem, proj, push, dev, gmail] = await Promise.all([n(memories), n(projects), n(pushSubscriptions), n(devices), n(gmailTokens)]);
  const providerReady = isProviderConfigured(provider);
  const checklist: ChecklistItem[] = [
    { id: "provider", label: "Connect an AI provider", done: providerReady },
    { id: "google", label: "Connect Google (mail & calendar)", done: gmail > 0 },
    { id: "memory", label: "Teach JARVIS something about you", done: mem > 0 },
    { id: "project", label: "Create a project", done: proj > 0 },
    { id: "push", label: "Enable notifications", done: push > 0 },
    { id: "device", label: "Pair your phone", done: dev > 0 },
  ];
  return {
    showWizard: !providerReady && !settings.setupDone,
    setupDone: settings.setupDone,
    featurePicks: settings.featurePicks,
    checklist,
    progress: Math.round((checklist.filter((c) => c.done).length / checklist.length) * 100),
  };
}
