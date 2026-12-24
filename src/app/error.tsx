"use client";

import { useEffect } from "react";
import { CenteredCard, CenteredPage } from "@/components/CenteredCard";
import { Button } from "@/components/ui/button";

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
    <CenteredPage>
      <CenteredCard
        title="Something went wrong"
        description={error.message || "An unexpected error occurred while rendering this page."}
      >
        <div className="grid gap-2">
          <Button onClick={() => reset()}>Try again</Button>
          <Button
            variant="secondary"
            // Full page load: a client navigation could keep the broken state.
            // eslint-disable-next-line @next/next/no-location-assign-relative-destination
            onClick={() => window.location.assign("/")}
          >
            Back to JARVIS
          </Button>
        </div>
      </CenteredCard>
    </CenteredPage>
  );
}
