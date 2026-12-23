import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/cn";

export const textareaVariants = cva("outline-none disabled:cursor-not-allowed disabled:opacity-50", {
  variants: {
    variant: {
      default: "min-h-16 w-full rounded-xl border border-border bg-input px-3 py-2 text-sm text-foreground placeholder:text-muted focus-visible:border-link",
      /** Caller supplies every style (skins theme it through className). */
      bare: "",
    },
  },
  defaultVariants: { variant: "default" },
});

function Textarea({ className, variant, ...props }: React.ComponentProps<"textarea"> & VariantProps<typeof textareaVariants>) {
  return <textarea data-slot="textarea" className={cn(textareaVariants({ variant }), className)} {...props} />;
}

export { Textarea };
