"use client";

import { useEffect } from "react";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[app] unhandled error:", error);
  }, [error]);

  return (
    <main className="flex min-h-[100dvh] flex-col items-center justify-center bg-neutral-950 px-6 text-center text-neutral-100">
      <h1 className="text-xl font-semibold tracking-tight">Something went wrong</h1>
      <p className="mt-2 max-w-md text-sm text-neutral-400">
        {error.message || "An unexpected error occurred while rendering this page."}
      </p>
      <div className="mt-6 flex gap-3">
        <button
          type="button"
          onClick={() => reset()}
          className="rounded-full bg-white px-5 py-2 text-sm font-medium text-neutral-950 transition hover:bg-neutral-200"
        >
          Try again
        </button>
        <a
          href="/os"
          className="rounded-full border border-neutral-700 px-5 py-2 text-sm font-medium text-neutral-200 transition hover:bg-neutral-900"
        >
          Back to JARVIS
        </a>
      </div>
    </main>
  );
}
