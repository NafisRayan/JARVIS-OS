"use client";

import { Toaster as Sonner, type ToasterProps } from "sonner";

/** App-wide toast host. Mount once near the root; call `toast()` from "sonner". */
function Toaster(props: ToasterProps) {
  return (
    <Sonner
      theme="dark"
      className="toaster group"
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
        } as React.CSSProperties
      }
      {...props}
    />
  );
}

export { Toaster };
