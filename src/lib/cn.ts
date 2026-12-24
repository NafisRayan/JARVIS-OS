import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/* tailwind-merge needs to know the project's custom tokens, otherwise
 * `text-tools-grey` and `text-[10px]` are guessed wrongly and one is dropped. */
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      color: [
        "tools-bg", "tools-panel", "tools-pill", "tools-pill-solid",
        "tools-grey", "tools-soft", "tools-ink", "tools-bright",
        "control", "control-hover", "hairline-soft", "link", "success", "warning",
      ],
      shadow: ["float", "focus"],
    },
    classGroups: {
      "font-size": [{ text: ["micro", "button", "row", "subhead"] }],
      ease: [{ ease: ["tools"] }],
      duration: [{ duration: ["250", "450"] }],
    },
  },
});

/** Joins class names and resolves Tailwind conflicts (later wins). */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
