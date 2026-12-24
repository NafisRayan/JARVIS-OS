"use client";

import { useId, type ComponentProps, type ComponentType, type ReactNode } from "react";
import { RotateCw } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { RadioGroupItem } from "@/components/ui/radio-group";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { ListState } from "@/lib/data-api";
import { cn } from "@/lib/cn";

/* Compositions of the shadcn primitives that views repeat. Views import
 * from here or from components/ui and only pass layout classes. */

/** Titled card: the unit of every settings / data page. */
export function SectionCard({
  title,
  description,
  action,
  children,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Card className={cn("min-w-0", className)}>
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          {title}
        </CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
        {action && <CardAction>{action}</CardAction>}
      </CardHeader>
      <CardContent className="flex flex-col gap-[15px]">{children}</CardContent>
    </Card>
  );
}

/** Page headline: one poster-sized statement per view. */
export function PageTitle({ className, ...props }: ComponentProps<"h1">) {
  return <h1 className={cn("font-display text-4xl font-medium text-balance", className)} {...props} />;
}

const SPOTLIGHT = {
  violet: "spotlight-violet",
  magenta: "spotlight-magenta",
  orange: "spotlight-orange",
  coral: "spotlight-coral",
} as const;

/** Gradient spotlight card: the atmosphere of an otherwise monochrome page.
 * One or two per page at most, never a section background. */
export function SpotlightCard({
  tone = "violet",
  title,
  action,
  children,
  className,
}: {
  tone?: keyof typeof SPOTLIGHT;
  title: ReactNode;
  action?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("relative flex min-w-0 flex-col gap-5 rounded-2xl p-[30px] text-sm text-foreground", SPOTLIGHT[tone], className)}>
      <div className="flex items-start justify-between gap-4">
        <h2 className="font-display text-2xl font-medium text-balance">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Label above a control. `children` receives the id to put on the control,
 * so the label is always associated. */
export function Field({
  label,
  hint,
  children,
  className,
}: {
  label: ReactNode;
  hint?: ReactNode;
  children: (id: string) => ReactNode;
  className?: string;
}) {
  const id = useId();
  return (
    <div className={cn("grid min-w-0 gap-2", className)}>
      <Label htmlFor={id}>{label}</Label>
      {children(id)}
      {hint && <Hint>{hint}</Hint>}
    </div>
  );
}

/** Checkbox with its label. */
export function CheckField({
  label,
  className,
  onCheckedChange,
  ...props
}: { label: ReactNode; onCheckedChange?: (checked: boolean) => void } & Omit<ComponentProps<typeof Checkbox>, "id" | "onCheckedChange">) {
  const id = useId();
  return (
    <div className={cn("flex min-w-0 items-center gap-2", className)}>
      <Checkbox id={id} onCheckedChange={(v) => onCheckedChange?.(v === true)} {...props} />
      <Label htmlFor={id} className="min-w-0 text-sm font-normal">
        {label}
      </Label>
    </div>
  );
}

/** Switch row: label (and optional help) left, switch right. */
export function SwitchField({
  label,
  hint,
  className,
  ...props
}: { label: ReactNode; hint?: ReactNode } & Omit<ComponentProps<typeof Switch>, "id">) {
  const id = useId();
  return (
    <div className={cn("flex items-center justify-between gap-4", className)}>
      <div className="grid min-w-0 gap-1">
        <Label htmlFor={id}>{label}</Label>
        {hint && <Hint>{hint}</Hint>}
      </div>
      <Switch id={id} {...props} />
    </div>
  );
}

/** One labelled option inside a RadioGroup. */
export function RadioField({ label, className, ...props }: { label: ReactNode } & Omit<ComponentProps<typeof RadioGroupItem>, "id">) {
  const id = useId();
  return (
    <div className={cn("flex min-w-0 items-center gap-2", className)}>
      <RadioGroupItem id={id} {...props} />
      <Label htmlFor={id} className="min-w-0 text-sm font-normal">
        {label}
      </Label>
    </div>
  );
}

/** Small explanatory copy. */
export function Hint({ className, ...props }: ComponentProps<"p">) {
  return <p className={cn("text-sm text-muted-foreground", className)} {...props} />;
}

/** Inline status text, announced politely. Renders nothing when empty. */
export function Status({ children, className }: { children: ReactNode; className?: string }) {
  if (!children) return null;
  return (
    <p role="status" className={cn("text-sm break-words text-muted-foreground", className)}>
      {children}
    </p>
  );
}

/** Error message box. */
export function Notice({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <Alert variant="destructive" className={className}>
      <AlertDescription className="break-words">{children}</AlertDescription>
    </Alert>
  );
}

/** Sub-heading inside a card. */
export function SubHeading({ className, ...props }: ComponentProps<"h3">) {
  return <h3 className={cn("text-lg", className)} {...props} />;
}

/** Wrap any control that needs a hover/focus tooltip. */
export function Tip({ label, side, children }: { label: ReactNode; side?: ComponentProps<typeof TooltipContent>["side"]; children: ReactNode }) {
  return (
    <Tooltip>
      {/* Only keyboard focus opens it: closing a dialog hands focus back to its
          trigger, and the tooltip would pop up uninvited. `target`, not
          `currentTarget`: some triggers wrap the control that gets focus. */}
      <TooltipTrigger asChild onFocus={(e) => !e.target.matches(":focus-visible") && e.preventDefault()}>
        {children}
      </TooltipTrigger>
      <TooltipContent side={side}>{label}</TooltipContent>
    </Tooltip>
  );
}

/** Icon-only button; `label` is both the accessible name and the tooltip. Full
 * size is a charcoal circle; the small sizes stay bare so rows of them read
 * quietly. */
export function IconButton({
  label,
  size = "icon",
  variant = size === "icon" ? "secondary" : "ghost",
  side,
  ...props
}: { label: string; side?: ComponentProps<typeof TooltipContent>["side"] } & Omit<ComponentProps<typeof Button>, "aria-label">) {
  return (
    <Tip label={label} side={side}>
      <Button variant={variant} size={size} aria-label={label} {...props} />
    </Tip>
  );
}

/** Tab strip whose panels the caller renders itself. Set `manual` when picking
 * a tab changes a setting: arrow keys then only move focus, and Enter or Space
 * picks. */
export function SegmentedTabs<T extends string>({
  items,
  active,
  onSelect,
  className,
  manual = false,
  "aria-label": ariaLabel,
}: {
  items: readonly { id: T; label: string; icon?: ComponentType<{ className?: string }> }[];
  active: T;
  onSelect: (id: T) => void;
  className?: string;
  manual?: boolean;
  "aria-label"?: string;
}) {
  return (
    <Tabs
      value={active}
      onValueChange={(v) => onSelect(v as T)}
      activationMode={manual ? "manual" : "automatic"}
      className={cn("max-w-full min-w-0", className)}
    >
      <TabsList aria-label={ariaLabel} className="max-w-full justify-start overflow-x-auto no-scrollbar">
        {items.map(({ id, label, icon: Icon }) => (
          <TabsTrigger key={id} value={id}>
            {Icon && <Icon aria-hidden />}
            {label}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}

/** Bordered, scrollable list. */
export function List({ className, ...props }: ComponentProps<"ul">) {
  return <ul className={cn("max-h-90 divide-y divide-hairline-soft overflow-y-auto rounded-md border", className)} {...props} />;
}

/** List row: content grows, trailing actions stay put. */
export function ListRow({ className, ...props }: ComponentProps<"li">) {
  return <li className={cn("flex items-center gap-2 px-[15px] py-2.5 text-row", className)} {...props} />;
}

/** Loading / error / empty states around a section's list. */
export function ListBody<T>({
  state,
  loading,
  retry,
  noun,
  empty,
  children,
}: {
  state: ListState<T>;
  loading: boolean;
  retry: () => void;
  noun: string;
  empty: ReactNode;
  children: (items: T[]) => ReactNode;
}) {
  if (state.status === "error") {
    return (
      <div className="flex flex-col items-start gap-3">
        <Notice>Failed to load {noun} — your session may have expired.</Notice>
        <Button variant="secondary" size="sm" onClick={retry}>
          <RotateCw aria-hidden /> Retry
        </Button>
      </div>
    );
  }
  if (state.status === "idle") {
    if (!loading) return null;
    return (
      <div role="status" aria-label={`Loading ${noun}`} className="grid gap-2">
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-9 w-2/3" />
      </div>
    );
  }
  if (state.items.length === 0) return <Hint>{empty}</Hint>;
  return <List>{children(state.items)}</List>;
}
