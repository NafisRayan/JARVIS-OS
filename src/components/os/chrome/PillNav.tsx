"use client";

import { cn } from "@/lib/cn";
import { OS_VIEWS, type OsView } from "../hooks/useOsView";
import { useSlidingIndicator } from "../hooks/useSlidingIndicator";
import { DataSettingsPill } from "./TopChrome";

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
  // Code has its own full-height shell, so the nav docks inside its top-right header.
  const compactMd = view === "code" || view === "browser";

  const isDataOrSettings = view === "data" || view === "settings";
  const hideNav = hidden || isDataOrSettings;

  return (
    <>
      {isDataOrSettings && (
        <div className="fixed top-[max(24px,env(safe-area-inset-top))] right-5 z-50 md:top-8 md:right-11">
          <DataSettingsPill activeView={view} />
        </div>
      )}
      <nav
      ref={containerRef}
      aria-label="Views"
      inert={hideNav}
      className={cn(
        "fixed z-50 flex max-w-[calc(100vw-20px)] items-center rounded-full bg-os-pill p-1 backdrop-blur-[10px]",
        "transition-[left,bottom,translate,opacity] duration-500 ease-os",
        "bottom-[calc(20px+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 sm:bottom-[calc(38px+env(safe-area-inset-bottom))]",
        compactLg && "lg:left-[18px] lg:translate-x-0",
        compactMd && "md:bottom-[calc(100%-10px)] md:left-[calc(100%-16px)] md:-translate-x-full md:translate-y-full",
        hideNav && "pointer-events-none opacity-0",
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
              "relative z-10 rounded-full px-3 text-[13px] leading-[42px] font-medium transition-colors duration-300 min-[390px]:px-4 min-[390px]:text-[15px] min-[390px]:leading-[46px]",
              "sm:px-[26px] sm:text-[16px] sm:leading-[52px]",
              active ? "text-os-ink" : "text-os-bright",
            )}
          >
            {v.label}
          </a>
        );
      })}
      </nav>
    </>
  );
}
