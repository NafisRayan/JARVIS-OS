"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";
import { filterTools, groupByCategory, type Tool } from "./catalog";

type Props = {
  open: boolean;
  onClose: () => void;
  onPick: (tool: Tool) => void;
};

/** Full-screen searchable list of every tool, grouped by category. */
export function ToolsOverlay({ open, onClose, onPick }: Props) {
  const [query, setQuery] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const tools = filterTools(query);
  const groups = groupByCategory(tools);

  useEffect(() => {
    if (!open) return;
    scrollRef.current?.scrollTo({ top: 0 });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [open, onClose]);

  return (
    <div
      ref={scrollRef}
      role="dialog"
      aria-modal="true"
      aria-label="All tools"
      inert={!open}
      className={cn(
        "fixed inset-0 z-50 overflow-y-auto scroll-smooth bg-black os-scrollbar",
        "px-5 pt-24 pb-[calc(160px+env(safe-area-inset-bottom))] sm:px-6 sm:pt-[130px] lg:px-11 lg:pt-[150px] lg:pb-[120px]",
        "transition-[opacity,translate] duration-450 ease-os",
        open ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-[3%] opacity-0",
      )}
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Close tools list"
        className="fixed top-[max(16px,env(safe-area-inset-top))] right-4 z-10 flex size-11 items-center justify-center rounded-full bg-os-chrome text-os-bright backdrop-blur-md transition-[background-color,scale] duration-200 ease-os hover:scale-105 hover:bg-os-chrome-hover sm:top-6 sm:right-6 sm:size-[52px]"
      >
        <X className="size-5" />
      </button>

      <div className="relative mb-10 flex flex-wrap items-baseline gap-x-6 gap-y-5 lg:mb-[54px]">
        <h2 className="text-[clamp(30px,2.7vw,52px)] leading-[0.94] font-medium tracking-[-0.028em]">All tools</h2>
        <p className="text-[clamp(30px,2.7vw,52px)] leading-[0.94] font-medium tracking-[-0.028em] text-os-grey-2 lg:absolute lg:left-[430px]">
          {tools.length} tool{tools.length === 1 ? "" : "s"}
        </p>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="SEARCH TOOLS"
          aria-label="Search tools"
          autoComplete="off"
          className="w-full border-b border-os-hairline bg-transparent px-1 py-2.5 font-os-mono text-base tracking-[0.08em] text-os-bright outline-none placeholder:text-os-grey focus:border-os-bright sm:ml-auto sm:w-[280px] sm:text-[13px]"
        />
      </div>

      <div className="border-t border-os-hairline">
        {groups.length === 0 && <p className="py-4 text-[19px]">No tools match.</p>}
        {groups.map(([cat, catTools]) => (
          <section key={cat} aria-label={cat}>
            <h3 className="pt-12 pb-[18px] text-2xl font-medium tracking-[-0.01em] md:pt-[78px] md:pb-[26px]">{cat}</h3>
            <ul>
              {catTools.map((t) => (
                <li key={t.title}>
                  <button
                    type="button"
                    onClick={() => onPick(t)}
                    className={cn(
                      "grid w-full grid-cols-[1fr_auto] gap-y-2.5 border-b border-os-bright/10 py-3.5 text-left transition-colors duration-250 hover:bg-os-bright/[0.045]",
                      "md:grid-cols-[19.6%_21.5%_1fr_14%] md:items-center md:gap-y-0",
                    )}
                  >
                    <span className="col-span-2 text-[17px] font-medium tracking-[-0.015em] md:col-span-1 md:col-start-2 md:text-[19px] md:whitespace-nowrap">
                      {t.title}
                    </span>
                    <span className="flex flex-wrap gap-1.5 md:flex-nowrap md:overflow-hidden">
                      {t.tags.map((tag) => (
                        <span
                          key={tag}
                          className="rounded-full bg-os-tag px-2.5 pt-1 pb-[5px] font-os-mono text-[10px] tracking-[0.05em] whitespace-nowrap text-os-soft"
                        >
                          {tag}
                        </span>
                      ))}
                    </span>
                    <span className="self-end justify-self-end text-base whitespace-nowrap text-os-soft md:self-auto">JARVIS</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
