"use client";

import { useState } from "react";
import { ChevronRight, Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { IconButton } from "@/components/shared/kit";
import { useCloseWhenDocked } from "@/hooks/useCloseOnLeave";
import { cn } from "@/lib/cn";

/** `dot`: ok = healthy, warn = needs attention, null / omitted = neutral. */
export type NavTopic<Id extends string = string> = {
  id: Id;
  label: string;
  sub: string;
  dot?: "ok" | "warn" | null;
};

type TopicNavProps<Id extends string> = {
  topics: readonly NavTopic<Id>[];
  active: Id;
  onPick: (id: Id) => void;
  /** Accessible name for the nav landmark, e.g. "Settings topics". */
  label: string;
};

/** The topic list of a settings / data page. Pages show it as a sidebar on lg
 * and through TopicSheet below that. */
export function TopicNav<Id extends string>({
  topics,
  active,
  onPick,
  label,
  className,
}: TopicNavProps<Id> & { className?: string }) {
  const hasDots = topics.some((t) => t.dot !== undefined);
  return (
    <nav aria-label={label} className={cn("flex flex-col gap-1", className)}>
      {topics.map((t) => (
        <Button
          key={t.id}
          size="lg"
          variant={active === t.id ? "secondary" : "ghost"}
          aria-current={active === t.id ? "true" : undefined}
          onClick={() => onPick(t.id)}
          className="w-full justify-start text-left"
        >
          {/* Drawn for every row once the list uses dots, so the labels line up. */}
          {hasDots && (
            <span
              aria-hidden
              className={cn("size-2 shrink-0 rounded-full", t.dot === "ok" && "bg-success", t.dot === "warn" && "bg-destructive")}
            />
          )}
          <span className="grid min-w-0 flex-1 leading-tight">
            <span className="truncate">{t.label}</span>
            <span className="truncate text-xs leading-tight font-normal text-muted-foreground">{t.sub}</span>
          </span>
          <ChevronRight aria-hidden className="text-muted-foreground" />
        </Button>
      ))}
    </nav>
  );
}

/** Below lg: a menu button that opens the topic list in a drawer. Picking a
 * topic closes it. */
export function TopicSheet<Id extends string>({ topics, active, onPick, label }: TopicNavProps<Id>) {
  const [open, setOpen] = useState(false);
  useCloseWhenDocked(open, () => setOpen(false));
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <IconButton label={`Show ${label.charAt(0).toLowerCase()}${label.slice(1)}`} className="lg:hidden">
          <Menu aria-hidden />
        </IconButton>
      </SheetTrigger>
      <SheetContent side="left" aria-describedby={undefined}>
        <SheetHeader>
          <SheetTitle>{label}</SheetTitle>
        </SheetHeader>
        <TopicNav
          topics={topics}
          active={active}
          label={label}
          className="min-h-0 flex-1 overflow-y-auto px-2 pb-4"
          onPick={(id) => {
            onPick(id);
            setOpen(false);
          }}
        />
      </SheetContent>
    </Sheet>
  );
}
