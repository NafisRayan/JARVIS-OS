import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/* tailwind-merge needs to know the project's custom tokens, otherwise
 * `text-os-grey` and `text-[10px]` are guessed wrongly and one is dropped. */
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      color: [
        "os-bg", "os-panel", "os-field", "os-tag", "os-chrome", "os-chrome-hover", "os-pill", "os-hairline",
        "os-grey", "os-grey-2", "os-soft", "os-ink", "os-bright",
        "surface", "surface-hover", "muted", "link", "success", "danger", "warning",
        "accent-deep", "accent-soft", "on-accent-soft", "on-brand", "knob", "on-knob",
      ],
    },
    classGroups: {
      "font-family": [{ font: ["os-sans", "os-mono"] }],
      ease: [{ ease: ["os"] }],
      duration: [{ duration: ["250", "450"] }],
    },
  },
});

/** Joins class names and resolves Tailwind conflicts (later wins). */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
