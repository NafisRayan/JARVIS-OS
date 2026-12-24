"use client";

import { useRef, type ComponentProps } from "react";
import { Button } from "@/components/ui/button";

/** A Button that opens the OS file picker. */
export function FilePick({
  onFiles,
  accept,
  multiple,
  variant = "secondary",
  ...props
}: { onFiles: (files: File[]) => void; accept?: string; multiple?: boolean } & Omit<
  ComponentProps<typeof Button>,
  "onClick" | "type" | "asChild"
>) {
  const inputRef = useRef<HTMLInputElement>(null);
  // Clear before opening, not after picking: that still lets the same file be
  // chosen twice, and some Chromium builds invalidate File handles on reset.
  const open = () => {
    if (!inputRef.current) return;
    inputRef.current.value = "";
    inputRef.current.click();
  };
  return (
    <>
      <Button variant={variant} {...props} onClick={open} />
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          if (files.length) onFiles(files);
        }}
      />
    </>
  );
}
