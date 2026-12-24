"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, LogOut } from "lucide-react";
import { TopicSections } from "./TopicSections";
import { TOPICS, useSettingsPage } from "./use-settings-page";
import { Hint, PageTitle, SegmentedTabs } from "@/components/shared/kit";
import { Button } from "@/components/ui/button";

/** Settings: category tabs + the category's cards in columns. Loads on
 * first open. */
export function SettingsView({ active }: { active: boolean }) {
  const router = useRouter();
  const page = useSettingsPage(active);

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    router.replace("/login");
    router.refresh();
  }

  return (
    <div className="no-scrollbar h-full overflow-y-auto px-[15px] pt-[max(24px,env(safe-area-inset-top))] pb-[calc(120px+env(safe-area-inset-bottom))] sm:px-[30px] sm:pt-10">
      <div className="mx-auto flex max-w-[1199px] flex-col gap-[30px]">
        <PageTitle className="pt-16 sm:pt-0">Settings</PageTitle>
        <div className="grid gap-[15px]">
          {/* Section tabs left, page actions right. */}
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-4">
            <SegmentedTabs aria-label="Settings sections" items={TOPICS} active={page.topic} onSelect={page.pick} />
            <nav aria-label="More" className="flex flex-wrap gap-2">
              <Button asChild variant="secondary" size="sm">
                <Link href="#/data">
                  My data <ArrowUpRight aria-hidden />
                </Link>
              </Button>
              <Button variant="secondary" size="sm" onClick={() => void logout()}>
                Log out <LogOut aria-hidden />
              </Button>
            </nav>
          </div>
          <Hint className="text-lg">{TOPICS.find((t) => t.id === page.topic)?.blurb}</Hint>
        </div>
        <div className="columns-1 gap-5 min-[810px]:columns-2 [&>*]:mb-5 [&>*]:break-inside-avoid">
          <TopicSections page={page} />
        </div>
      </div>
    </div>
  );
}
