import * as React from "react";
import { Slot } from "radix-ui";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/cn";

/* Single source of truth for every clickable control. `default`..`link` are
 * the stock shadcn variants (mapped onto the Neon-noir tokens); the `os*`
 * variants carry the /os skin's pill chrome so views never re-declare it. */
/* Layout/typography shared by the stock shadcn variants. The os* and bare
 * variants deliberately skip it so they add nothing the caller didn't ask for. */
const control =
  "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full text-sm font-medium [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4";

export const buttonVariants = cva(
  "disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        default: `${control} bg-primary text-primary-foreground hover:bg-primary/90`,
        destructive: `${control} bg-destructive text-white hover:bg-destructive/90`,
        outline: `${control} border border-border bg-transparent text-foreground hover:bg-surface-hover`,
        secondary: `${control} bg-surface text-foreground hover:bg-surface-hover`,
        ghost: `${control} text-foreground hover:bg-surface-hover`,
        link: `${control} rounded-none text-link underline-offset-4 hover:underline`,
        /** Round translucent chrome button (e.g. the overlay close ✕). */
        osChrome:
          "flex items-center justify-center rounded-full bg-os-chrome text-os-bright backdrop-blur-md transition-[background-color,scale] duration-200 ease-os hover:scale-105 hover:bg-os-chrome-hover",
        /** Full-width list row button. */
        osRow: "w-full text-left transition-colors duration-250 hover:bg-os-bright/[0.045]",
        /** Solid white call-to-action pill on the /os canvas. */
        osPrimary: "rounded-full bg-os-bright text-os-ink transition-transform duration-250 ease-os hover:scale-105",
        /** Segment button inside the /os grid/list toggle. */
        osToggle: "relative z-10 flex size-11 items-center justify-center rounded-full transition-colors duration-300 sm:size-[54px]",
        /** Unstyled reset: caller supplies all styling through className. */
        bare: "",
      },
      size: {
        default: "h-9 px-4 py-2",
        sm: "h-8 gap-1.5 px-3",
        lg: "h-10 px-6",
        icon: "size-9",
        none: "",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

function Button({
  className,
  variant,
  size,
  asChild = false,
  type,
  ...props
}: React.ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "button";
  return (
    <Comp
      data-slot="button"
      type={asChild ? undefined : (type ?? "button")}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}

export { Button };
