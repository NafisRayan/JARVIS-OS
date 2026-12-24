"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
        "fixed inset-0 z-50 overflow-y-auto scroll-smooth bg-black tools-scrollbar",
        "px-5 pt-24 pb-[calc(160px+env(safe-area-inset-bottom))] sm:px-6 sm:pt-[130px] lg:px-11 lg:pt-[150px] lg:pb-[120px]",
        "transition-[opacity,translate] duration-450 ease-tools",
        open ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-[3%] opacity-0",
      )}
    >
      <Button
        variant="toolsChrome"
        size="none"
        onClick={onClose}
        aria-label="Close tools list"
        className="fixed top-[max(16px,env(safe-area-inset-top))] right-4 z-10 size-11 sm:top-6 sm:right-6 sm:size-[52px]"
      >
        <X className="size-5" />
      </Button>

      <div className="relative mb-10 flex flex-wrap items-baseline gap-x-6 gap-y-5 lg:mb-[54px]">
        <h2 className="text-[clamp(30px,2.7vw,52px)] leading-[0.94] font-medium tracking-[-0.028em]">All tools</h2>
        <p className="text-[clamp(30px,2.7vw,52px)] leading-[0.94] font-medium tracking-[-0.028em] text-tools-grey-2 lg:absolute lg:left-[430px]">
          {tools.length} tool{tools.length === 1 ? "" : "s"}
        </p>
        <Input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="SEARCH TOOLS"
          aria-label="Search tools"
          autoComplete="off"
          variant="toolsUnderline"
          className="sm:ml-auto sm:w-[280px]"
        />
      </div>

      <div className="border-t border-tools-hairline">
        {groups.length === 0 && <p className="py-4 text-[19px]">No tools match.</p>}
        {groups.map(([cat, catTools]) => (
          <section key={cat} aria-label={cat}>
            <h3 className="pt-12 pb-[18px] text-[24px] leading-[32px] font-medium tracking-[-0.01em] md:pt-[78px] md:pb-[26px]">{cat}</h3>
            <ul>
              {catTools.map((t) => (
                <li key={t.title}>
                  <Button
                    variant="toolsRow"
                    size="none"
                    onClick={() => onPick(t)}
                    className={cn(
                      "grid grid-cols-[1fr_auto] gap-y-2.5 border-b border-tools-bright/10 py-3.5",
                      "md:grid-cols-[19.6%_21.5%_1fr_14%] md:items-center md:gap-y-0",
                    )}
                  >
                    <span className="col-span-2 text-[17px] font-medium tracking-[-0.015em] md:col-span-1 md:col-start-2 md:text-[19px] md:whitespace-nowrap">
                      {t.title}
                    </span>
                    <span className="flex flex-wrap gap-1.5 md:flex-nowrap md:overflow-hidden">
                      {t.tags.map((tag) => (
                        <Badge key={tag} variant="toolsTag">
                          {tag}
                        </Badge>
                      ))}
                    </span>
                    <span className="self-end justify-self-end text-[16px] leading-[1.5] whitespace-nowrap text-tools-soft md:self-auto">JARVIS</span>
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
