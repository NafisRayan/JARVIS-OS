"use client";

import { CenteredCard, CenteredPage } from "@/components/CenteredCard";
import { Button } from "@/components/ui/button";
import { inter, mona, plexMono } from "./fonts";
// This file replaces the root layout, so it brings its own styles and fonts
// and may only use primitives that need no provider (no tooltips or confirm).
import "./globals.css";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en" className={`${inter.variable} ${mona.variable} ${plexMono.variable} antialiased`}>
      <body>
        <CenteredPage>
          <CenteredCard title="Application error" description={error.message || "A critical error occurred. Reload or try again."}>
            <Button className="w-full" onClick={() => reset()}>
              Reload
            </Button>
          </CenteredCard>
        </CenteredPage>
      </body>
    </html>
  );
}
