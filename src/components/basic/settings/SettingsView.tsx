"use client";

import Link from "next/link";
import { ArrowLeft, ArrowUpRight } from "lucide-react";
import { TopicSections } from "@/components/settings/TopicSections";
import { useSettingsPage } from "@/components/settings/use-settings-page";
import { TopicNav, TopicSheet } from "@/components/shared/topic-nav";
import { Button } from "@/components/ui/button";

/** Two-pane /basic settings: topic sidebar (desktop) / drawer (mobile), one
 * topic at a time right. */
export default function SettingsView() {
  const page = useSettingsPage(true);
  const nav = { label: "Settings topics", topics: page.topics, active: page.topic, onPick: page.pick };

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-6 md:px-6 md:py-8">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <TopicSheet {...nav} />
          <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        </div>
        <div className="flex items-center gap-2">
          <Button asChild variant="ghost" size="sm">
            <a href="/os">
              OS UI <ArrowUpRight aria-hidden />
            </a>
          </Button>
          <Button asChild variant="ghost" size="sm">
            <Link href="/basic">
              <ArrowLeft aria-hidden /> Back to chat
            </Link>
          </Button>
        </div>
      </header>
      <div className="flex gap-8">
        <aside className="hidden w-60 shrink-0 lg:block">
          <TopicNav {...nav} className="sticky top-8" />
        </aside>
        <div className="flex max-w-2xl min-w-0 flex-1 flex-col gap-4">
          <TopicSections page={page} />
        </div>
      </div>
    </div>
  );
}
