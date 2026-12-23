import type { ReactNode } from "react";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { cn } from "@/lib/cn";

/** Card for the standalone screens (login, pair, lock, errors). Needs no
 * context provider: global-error.tsx renders it outside the root layout. */
export function CenteredCard({ title, description, children }: { title: ReactNode; description?: ReactNode; children: ReactNode }) {
  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description && <CardDescription className="min-w-0 break-words">{description}</CardDescription>}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

/** Full-height page that centres one card. */
export function CenteredPage({ className, children }: { className?: string; children: ReactNode }) {
  return <main className={cn("flex min-h-dvh flex-col items-center justify-center p-4", className)}>{children}</main>;
}
