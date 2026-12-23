"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowLeft, TriangleAlert, X } from "lucide-react";
import { IconButton, Tip } from "@/components/shared/kit";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";

/* Frame shared by the Code and Browser studios. `theme` is a layout switch
 * only: under /os the floating nav sits bottom-center on phones and docks
 * inside the studio header at top-right on md+, so both spots stay free. */
export type StudioTheme = "os" | "basic";

export function StudioShell({ theme, children }: { theme: StudioTheme; children: ReactNode }) {
  return (
    <div
      className={cn(
        "flex h-dvh w-full flex-col overflow-hidden bg-background pt-[env(safe-area-inset-top)] text-foreground",
        theme === "os" ? "pb-[calc(76px+env(safe-area-inset-bottom))] md:pb-0" : "pb-[env(safe-area-inset-bottom)]",
      )}
    >
      {children}
    </div>
  );
}

export function StudioHeader({
  theme,
  backHref,
  leading,
  title,
  badge,
  subtitle,
  children,
}: {
  theme: StudioTheme;
  backHref?: string;
  /** Controls before the title (e.g. the drawer button). */
  leading?: ReactNode;
  title: ReactNode;
  badge?: ReactNode;
  subtitle?: ReactNode;
  /** Controls on the right. */
  children?: ReactNode;
}) {
  return (
    <header
      className={cn(
        "flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-4 py-3",
        theme === "os" && "md:min-h-20 md:pr-[330px]",
      )}
    >
      <div className="flex max-w-full min-w-0 items-center gap-2">
        {leading}
        {backHref && (
          <Tip label="Back to chat">
            <Button asChild variant="ghost" size="icon">
              <Link href={backHref} aria-label="Back to chat">
                <ArrowLeft aria-hidden />
              </Link>
            </Button>
          </Tip>
        )}
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="truncate text-2xl font-semibold tracking-tight">{title}</h1>
            {badge}
          </div>
          {subtitle && <p className="truncate text-sm text-muted-foreground">{subtitle}</p>}
        </div>
      </div>
      <div className="flex max-w-full min-w-0 flex-wrap items-center gap-2">{children}</div>
    </header>
  );
}

/** Banner under the header: a dismissible error, or a standing setup warning. */
export function StudioBanner({ message, onDismiss }: { message: string; onDismiss?: () => void }) {
  return (
    <div className="flex shrink-0 items-center gap-2 border-b p-2">
      <Alert variant={onDismiss ? "destructive" : "default"} role={onDismiss ? "alert" : "status"} className="min-w-0 flex-1">
        <TriangleAlert aria-hidden />
        <AlertDescription className="max-h-32 min-w-0 overflow-y-auto break-words">{message}</AlertDescription>
      </Alert>
      {onDismiss && (
        <IconButton label="Dismiss error" onClick={onDismiss}>
          <X aria-hidden />
        </IconButton>
      )}
    </div>
  );
}
