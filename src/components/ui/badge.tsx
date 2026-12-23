import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/cn"
import { Slot } from "radix-ui"

const base =
  "inline-flex w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-full border border-transparent px-2 py-0.5 text-xs font-medium whitespace-nowrap transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&>svg]:pointer-events-none [&>svg]:size-3"

const badgeVariants = cva(
  "",
  {
    variants: {
      variant: {
        default: [base, "bg-primary text-primary-foreground [a&]:hover:bg-primary/90"],
        secondary: [base, "bg-secondary text-secondary-foreground [a&]:hover:bg-secondary/90"],
        destructive: [base, "bg-destructive text-white focus-visible:ring-destructive/20 dark:bg-destructive/60 dark:focus-visible:ring-destructive/40 [a&]:hover:bg-destructive/90"],
        outline: [base, "border-border text-foreground [a&]:hover:bg-accent [a&]:hover:text-accent-foreground"],
        ghost: [base, "[a&]:hover:bg-accent [a&]:hover:text-accent-foreground"],
        link: [base, "text-primary underline-offset-4 [a&]:hover:underline"],
        /* /#/tools mono tag. */
        toolsTag:
          "rounded-full bg-tools-tag px-2.5 pt-1 pb-[5px] font-tools-mono text-[10px] tracking-[0.05em] whitespace-nowrap text-tools-soft",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function Badge({
  className,
  variant = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"span"> &
  VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "span"

  return (
    <Comp
      data-slot="badge"
      data-variant={variant}
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  )
}

export { Badge, badgeVariants }
