import * as React from "react"
import { cn } from "@/lib/cn"

/* The /#/tools hairline search field. */
const toolsUnderline =
  "w-full border-b border-tools-hairline bg-transparent px-1 py-2.5 font-tools-mono text-[16px] leading-[1.5] tracking-[0.08em] text-tools-bright transition-[background-color,border-color,color,opacity] duration-250 ease-[ease] outline-none placeholder:text-tools-grey focus:border-tools-bright sm:text-[13px]"

function Input({
  className,
  type,
  variant = "default",
  ...props
}: React.ComponentProps<"input"> & { variant?: "default" | "toolsUnderline" }) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        variant === "toolsUnderline" && toolsUnderline,
        variant === "default" && [
        "h-11 w-full min-w-0 rounded-md border border-input bg-control px-3.5 py-2.5 text-[16px] transition-[color,box-shadow] outline-none file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm",
        " focus-visible:border-ring focus-visible:shadow-focus",
        "aria-invalid:border-destructive",
        ],
        className
      )}
      {...props}
    />
  )
}

export { Input }
