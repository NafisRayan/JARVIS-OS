import * as React from "react";
import { Slot } from "radix-ui";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/cn";

const pill =
  "inline-flex w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-full border border-transparent px-2 py-0.5 text-xs font-medium whitespace-nowrap [&>svg]:pointer-events-none [&>svg]:size-3";

export const badgeVariants = cva(
  "",
  {
    variants: {
      variant: {
        default: `${pill} bg-primary text-primary-foreground`,
        secondary: `${pill} bg-surface-hover text-foreground`,
        destructive: `${pill} bg-destructive text-white`,
        outline: `${pill} border-border text-foreground`,
        success: `${pill} bg-success/15 text-success`,
        warning: `${pill} bg-warning/15 text-warning`,
        /** /os mono tag pill. */
        osTag: "rounded-full bg-os-tag px-2.5 pt-1 pb-[5px] font-os-mono text-[10px] tracking-[0.05em] whitespace-nowrap text-os-soft",
      },
    },
    defaultVariants: { variant: "default" },
  },
);

function Badge({
  className,
  variant,
  asChild = false,
  ...props
}: React.ComponentProps<"span"> & VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "span";
  return <Comp data-slot="badge" className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge };
