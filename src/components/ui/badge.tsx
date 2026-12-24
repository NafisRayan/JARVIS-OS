import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/cn"
import { Slot } from "radix-ui"

const base =
  "inline-flex w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-sm px-2 py-1 text-xs font-medium whitespace-nowrap transition-[color,box-shadow] aria-invalid:border-destructive [&>svg]:pointer-events-none [&>svg]:size-3 focus-visible:border-ring focus-visible:shadow-focus"

const badgeVariants = cva(
  "",
  {
    variants: {
      variant: {
        default: [base, "bg-primary text-primary-foreground"],
        secondary: [base, "bg-control text-foreground"],
        destructive: [base, "bg-control text-destructive"],
        /* Quiet metadata. As a link it reads in the accent colour. */
        outline: [base, "bg-control text-muted-foreground [a&]:text-link [a&]:hover:underline"],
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
