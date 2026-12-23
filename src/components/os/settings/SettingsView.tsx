"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, LogOut } from "lucide-react";
import { TopicSections } from "@/components/settings/TopicSections";
import { useSettingsPage } from "@/components/settings/use-settings-page";
import { Hint, SegmentedTabs } from "@/components/shared/kit";
import { Button } from "@/components/ui/button";

/** /os settings: category tabs + the category's cards in columns. Loads on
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
    <div className="no-scrollbar h-full overflow-y-auto px-4 pt-[max(32px,env(safe-area-inset-top))] pb-[calc(120px+env(safe-area-inset-bottom))] sm:px-10">
      <div className="flex flex-col gap-6">
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <div className="grid gap-2">
          {/* The floating nav covers the top-right corner, so the links sit here. */}
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-4">
            <SegmentedTabs aria-label="Settings sections" items={page.topics} active={page.topic} onSelect={page.pick} />
            <nav aria-label="More" className="flex flex-wrap gap-2">
              <Button asChild variant="outline" size="sm">
                <Link href="#/data">
                  My data <ArrowUpRight aria-hidden />
                </Link>
              </Button>
              <Button asChild variant="outline" size="sm">
                <Link href="/basic">
                  Basic UI <ArrowUpRight aria-hidden />
                </Link>
              </Button>
              <Button variant="outline" size="sm" onClick={() => void logout()}>
                Log out <LogOut aria-hidden />
              </Button>
            </nav>
          </div>
          <Hint>{page.topics.find((t) => t.id === page.topic)?.blurb}</Hint>
        </div>
        <div className="columns-1 gap-4 lg:columns-2 [&>*]:mb-4 [&>*]:break-inside-avoid">
          <TopicSections page={page} />
        </div>
      </div>
    </div>
  );
}
