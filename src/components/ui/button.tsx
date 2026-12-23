import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/cn"
import { Slot } from "radix-ui"

/* Stock shadcn base. Applied per variant so the os* variants below, which
 * reproduce the /#/tools chrome exactly, start from nothing. */
const base =
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-md text-sm font-medium whitespace-nowrap transition-all outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4"

/* The pink keyboard-focus ring used only on the Tools page. */
const toolsFocus =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tools-focus"

const buttonVariants = cva(
  "",
  {
    variants: {
      variant: {
        default: [base, "bg-primary text-primary-foreground hover:bg-primary/90"],
        destructive: [base, "bg-destructive text-white hover:bg-destructive/90 focus-visible:ring-destructive/20 dark:bg-destructive/60 dark:focus-visible:ring-destructive/40"],
        outline: [base, "border bg-background shadow-xs hover:bg-accent hover:text-accent-foreground dark:border-input dark:bg-input/30 dark:hover:bg-input/50"],
        secondary: [base, "bg-secondary text-secondary-foreground hover:bg-secondary/80"],
        ghost: [base, "hover:bg-accent hover:text-accent-foreground dark:hover:bg-accent/50"],
        link: [base, "text-primary underline-offset-4 hover:underline"],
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
        default: "h-9 px-4 py-2 has-[>svg]:px-3",
        xs: "h-6 gap-1 rounded-md px-2 text-xs has-[>svg]:px-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-8 gap-1.5 rounded-md px-3 has-[>svg]:px-2.5",
        lg: "h-10 rounded-md px-6 has-[>svg]:px-4",
        icon: "size-9",
        "icon-xs": "size-6 rounded-md [&_svg:not([class*='size-'])]:size-3",
        "icon-sm": "size-8",
        "icon-lg": "size-10",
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
