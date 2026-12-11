"use client";

import { cn } from "@/lib/cn";
import { OS_VIEWS, type OsView } from "../hooks/useOsView";
import { useSlidingIndicator } from "../hooks/useSlidingIndicator";

type Props = {
  view: OsView;
  /** Hidden while the full-screen tools list is open. */
  hidden: boolean;
  /** Chat view with the desktop sidebar open: dock bottom-left in its footer. */
  dockedLeft: boolean;
};

/** Floating Tools / Chat / Data / Settings capsule. It glides between three spots:
 * bottom-center (default, and always on phones), bottom-left inside the chat
 * sidebar footer (lg+), and top-right on Data and Settings (md+). */
export function PillNav({ view, hidden, dockedLeft }: Props) {
  const { containerRef, indicatorRef } = useSlidingIndicator<HTMLElement, HTMLSpanElement>(view);
  const compactLg = view === "chat" && dockedLeft;
  // Data + Settings are long scrolling pages: the nav moves out of the way, top-right.
  const compactMd = view === "settings" || view === "data";

  return (
    <nav
      ref={containerRef}
      aria-label="Views"
      inert={hidden}
      className={cn(
        "fixed z-50 flex items-center rounded-full bg-os-pill p-1 backdrop-blur-[10px]",
        "transition-[left,bottom,translate,opacity] duration-500 ease-os",
        "bottom-[calc(20px+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 sm:bottom-[calc(38px+env(safe-area-inset-bottom))]",
        compactLg && "lg:left-[18px] lg:translate-x-0",
        compactMd && "md:bottom-[calc(100%-24px)] md:left-[calc(100%-44px)] md:-translate-x-full md:translate-y-full",
        hidden && "pointer-events-none opacity-0",
      )}
    >
      <span
        ref={indicatorRef}
        aria-hidden
        className="absolute top-1 bottom-1 z-0 rounded-full bg-os-bright transition-[left,width] duration-400 ease-os"
      />
      {OS_VIEWS.map((v) => {
        const active = v.id === view;
        return (
          <a
            key={v.id}
            href={`#/${v.id}`}
            data-active={active}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative z-10 rounded-full px-4 text-[15px] leading-[46px] font-medium transition-colors duration-300",
              "sm:px-[33px] sm:text-[17px] sm:leading-[56px]",
              compactLg && "lg:px-[22px] lg:text-[15px] lg:leading-[54px]",
              compactMd && "md:px-[26px] md:text-[15px] md:leading-[52px]",
              active ? "text-os-ink" : "text-os-bright",
            )}
          >
            {v.label}
          </a>
        );
      })}
    </nav>
  );
}
