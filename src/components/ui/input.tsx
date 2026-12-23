import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/cn";

export const inputVariants = cva("outline-none disabled:cursor-not-allowed disabled:opacity-50", {
  variants: {
    variant: {
      default:
        "h-9 w-full min-w-0 rounded-xl border border-border bg-input px-3 py-1 text-sm text-foreground placeholder:text-muted focus-visible:border-link",
      /** /os hairline search field: borderless except an underline. */
      osUnderline:
        "w-full border-b border-os-hairline bg-transparent px-1 py-2.5 font-os-mono text-base tracking-[0.08em] text-os-bright placeholder:text-os-grey focus:border-os-bright sm:text-[13px]",
      bare: "",
    },
  },
  defaultVariants: { variant: "default" },
});

function Input({ className, type, variant, ...props }: React.ComponentProps<"input"> & VariantProps<typeof inputVariants>) {
  return <input type={type} data-slot="input" className={cn(inputVariants({ variant }), className)} {...props} />;
}

export { Input };
