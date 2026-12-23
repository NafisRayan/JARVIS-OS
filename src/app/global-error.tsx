"use client";

import { Button } from "@/components/ui/button";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body className="flex min-h-[100dvh] flex-col items-center justify-center bg-neutral-950 px-6 text-center text-neutral-100 antialiased">
        <h1 className="text-xl font-semibold tracking-tight">Application error</h1>
        <p className="mt-2 max-w-md text-sm text-neutral-400">
          {error.message || "A critical error occurred. Reload or try again."}
        </p>
        <Button
          variant="bare"
          size="none"
          type="button"
          onClick={() => reset()}
          className="mt-6 rounded-full bg-white px-5 py-2 text-sm font-medium text-neutral-950 transition hover:bg-neutral-200"
        >
          Reload
        </Button>
      </body>
    </html>
  );
}
