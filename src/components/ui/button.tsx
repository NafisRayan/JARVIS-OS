import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/cn"
import { Slot } from "radix-ui"

/* Every action is a pill or a circle. Applied per variant so the tools*
 * variants below, which draw the Tools page chrome, start from nothing. */
const base =
  "relative inline-flex shrink-0 items-center justify-center gap-2 rounded-full text-button whitespace-nowrap transition-[background-color,color,scale,opacity] duration-200 outline-none active:scale-[0.96] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4"

/* Small pills keep a 44px touch target without growing visually. */
const touch =
  "pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-1.5"

/* The pink keyboard-focus ring used only on the Tools page. */
const toolsFocus =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tools-focus"

const buttonVariants = cva(
  "",
  {
    variants: {
      variant: {
        /* White pill: the one primary action of a view, card or dialog. */
        default: [base, "bg-primary text-primary-foreground hover:bg-primary/90"],
        /* Charcoal pill, one step above the surface it sits on. */
        secondary: [base, "bg-control text-foreground hover:bg-control-hover"],
        destructive: [base, "bg-control text-destructive hover:bg-control-hover"],
        /* On top of gradient cards and imagery. */
        translucent: [base, "bg-secondary/80 text-foreground backdrop-blur-md hover:bg-secondary"],
        ghost: [base, "text-foreground hover:bg-accent"],
        link: [base, "rounded-sm text-link underline-offset-4 hover:underline active:scale-100"],
        /* /#/tools chrome. Pair with size="none". */
        toolsChrome: [
          toolsFocus,
          "flex items-center justify-center rounded-full bg-tools-chrome text-tools-bright backdrop-blur-md transition-[background-color,scale] duration-200 ease-tools hover:scale-105 hover:bg-tools-chrome-hover",
        ],
        toolsRow: [
          toolsFocus,
          "w-full text-left transition-colors duration-250 ease-[ease] hover:bg-tools-bright/[0.045]",
        ],
        toolsPrimary: [
          toolsFocus,
          "rounded-full bg-tools-bright text-tools-ink transition-transform duration-250 ease-tools hover:scale-105",
        ],
        toolsToggle: [
          toolsFocus,
          "relative z-10 flex size-11 items-center justify-center rounded-full transition-colors duration-300 ease-[ease] sm:size-[54px]",
        ],
        toolsLink: [
          toolsFocus,
          "transition-[background-color,border-color,color,opacity] duration-250 ease-[ease]",
        ],
        toolsNav: [toolsFocus, "rounded-full font-medium transition-colors"],
        toolsText: [
          toolsFocus,
          "font-tools-mono text-tools-soft transition-[background-color,border-color,color,opacity] duration-250 ease-[ease] hover:text-tools-bright",
        ],
        toolsTile: [toolsFocus, "shrink-0 overflow-hidden rounded-[12px]"],
      },
      size: {
        default: "h-11 px-[15px]",
        sm: ["h-9 gap-1.5 px-3.5", touch],
        lg: "h-12 px-5",
        /* 40px circles, 44px where a finger does the pointing. */
        icon: "size-10 pointer-coarse:size-11",
        "icon-sm": ["size-8", touch],
        "icon-xs": ["size-6 [&_svg:not([class*='size-'])]:size-3", touch],
        none: "",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  type,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot.Root : "button"

  return (
    <Comp
      // Default to a non-submitting button; forms opt in with type="submit".
      type={asChild ? type : (type ?? "button")}
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
