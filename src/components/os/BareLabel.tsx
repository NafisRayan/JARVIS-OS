import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";
import { Label } from "@/components/ui/label";

/** Shared `Label` with its typography/layout defaults reset so the /os skin
 * can theme it purely through `className` (same role as `variant="bare"`). */
export function BareLabel({ className, ...props }: ComponentProps<typeof Label>) {
  return (
    <Label
      className={cn("items-stretch gap-0 text-[length:inherit] leading-[inherit] font-[weight:inherit] select-auto", className)}
      {...props}
    />
  );
}
