"use client";

import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/button";
import { NAV_VIEWS, type AppView } from "./useView";
import { useSlidingIndicator } from "./useSlidingIndicator";
import { DataSettingsPill } from "./TopChrome";

type Props = {
  view: AppView;
  /** Hidden while the full-screen tools list is open. */
  hidden: boolean;
  /** Chat view with the desktop sidebar open: dock bottom-left in its footer. */
  dockedLeft: boolean;
};

/** Floating Tools / Chat / Data / Settings capsule. It glides between three spots:
 * bottom-center (default, and always on phones), bottom-left inside the chat
 * sidebar footer (lg+), and top-right on Data and Settings (md+). On Tools it
 * keeps that page's own chrome; elsewhere selection is a surface lift. */
export function PillNav({ view, hidden, dockedLeft }: Props) {
  const { containerRef, indicatorRef } = useSlidingIndicator<HTMLElement, HTMLSpanElement>(view);
  const onTools = view === "tools";
  const compactLg = view === "chat" && dockedLeft;
  // Code has its own full-height shell, so the nav docks inside its top-right header.
  const compactMd = view === "code" || view === "browser";
  // Docked states share space with host chrome (Code header reserve is
  // md:pr-[330px]; the chat sidebar footer holds LOG OUT) — the pill shrinks
  // there instead of floating its full fluid size over controls.
  const compact = compactLg || compactMd;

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
        // Fluid pill: paddings/height/type scale continuously with the
        // viewport (clamp), so the capsule fits every width from 320px phones
        // to ultra-wide without stepped jumps. whitespace-nowrap keeps the
        // single-row pill shape; max-w guards pathological locales.
        "fixed z-50 flex max-w-[calc(100vw-16px)] items-center whitespace-nowrap rounded-full",
        onTools ? "bg-tools-pill backdrop-blur-[10px]" : "voice bg-background shadow-float",
        compact ? "p-1" : "p-[clamp(3px,0.5vw,6px)]",
        "transition-[left,bottom,translate,opacity] duration-500 ease-tools",
        "bottom-[calc(16px+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 sm:bottom-[calc(38px+env(safe-area-inset-bottom))]",
        compactLg && "lg:left-[18px] lg:bottom-[calc(16px+env(safe-area-inset-bottom))] lg:translate-x-0",
        compactMd && "md:bottom-[calc(100%-19px-env(safe-area-inset-top))] md:left-[calc(100%-16px)] md:-translate-x-full md:translate-y-full",
        hideNav && "pointer-events-none opacity-0",
      )}
    >
      <span
        ref={indicatorRef}
        aria-hidden
        className={cn(
          "absolute top-1 bottom-1 z-0 rounded-full transition-[left,width] duration-400 ease-tools",
          onTools ? "bg-tools-bright" : "bg-secondary",
        )}
      />
      {NAV_VIEWS.map((v) => {
        const active = v.id === view;
        return (
          <Button
            asChild
            key={v.id}
            variant="toolsNav"
            size="none"
            className={cn(
              compact
                ? "relative z-10 px-[14px] text-[12px] leading-[34px] duration-300 ease-[ease]"
                : "relative z-10 px-[clamp(10px,2vw,26px)] text-[clamp(12px,1.4vw,16px)] leading-[clamp(34px,3.6vw,52px)] duration-300 ease-[ease]",
              onTools ? (active ? "text-tools-ink" : "text-tools-bright") : active ? "text-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            <a href={`#/${v.id}`} data-active={active} aria-current={active ? "page" : undefined}>
              {v.label}
            </a>
          </Button>
        );
      })}
      </nav>
    </>
  );
}
