import type { ReactNode } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/cn";

/** One statement and one card: login, pair, lock and error screens. Needs no
 * context provider: global-error.tsx renders it outside the root layout. */
export function CenteredCard({ title, description, children }: { title: ReactNode; description?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex w-full max-w-md flex-col gap-[30px]">
      <div className="grid gap-[15px]">
        <h1 className="font-display text-3xl font-medium text-balance">{title}</h1>
        {description && <p className="min-w-0 text-lg break-words text-muted-foreground">{description}</p>}
      </div>
      <Card>
        <CardContent>{children}</CardContent>
      </Card>
    </div>
  );
}

/** Full-height page that centres one card. */
export function CenteredPage({ className, children }: { className?: string; children: ReactNode }) {
  return <main className={cn("flex min-h-dvh flex-col items-center justify-center p-5 voice", className)}>{children}</main>;
}
