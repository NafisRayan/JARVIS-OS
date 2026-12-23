"use client";

import type { ComponentProps } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";

const sizes = { 7: "h-7 w-7", 8: "h-8 w-8", 9: "h-9 w-9", 10: "h-10 w-10" } as const;

/** Round icon-only button of the /basic chat skin; `label` is both the
 * accessible name and the hover tooltip. Tone/extra states via className. */
export function ChatIconButton({
  label,
  size = 8,
  className,
  ...props
}: { label: string; size?: keyof typeof sizes } & Omit<ComponentProps<typeof Button>, "variant" | "size" | "aria-label">) {
  return (
    <Button
      variant="bare"
      size="none"
      data-tip={label}
      aria-label={label}
      {...props}
      className={cn("flex items-center justify-center rounded-full hover:bg-surface-hover", sizes[size], className)}
    />
  );
}
