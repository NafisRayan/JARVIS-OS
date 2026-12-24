"use client";

import type { ReactNode } from "react";
import { TriangleAlert, X } from "lucide-react";
import { IconButton } from "@/components/shared/kit";
import { Alert, AlertDescription } from "@/components/ui/alert";

/* Frame shared by the Code and Browser studios. The floating nav sits
 * bottom-center on phones and docks inside the studio header at top-right on
 * md+, so both spots stay free. */

export function StudioShell({ children }: { children: ReactNode }) {
  return (
    <div
      className="flex h-dvh w-full flex-col overflow-hidden bg-background pt-[env(safe-area-inset-top)] pb-[calc(76px+env(safe-area-inset-bottom))] text-foreground md:pb-0"
    >
      {children}
    </div>
  );
}

export function StudioHeader({
  leading,
  title,
  badge,
  subtitle,
  children,
}: {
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
      className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-hairline-soft px-5 py-3 md:min-h-20 md:pr-[330px]"
    >
      <div className="flex max-w-full min-w-0 items-center gap-2">
        {leading}
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="truncate font-display text-xl font-medium">{title}</h1>
            {badge}
          </div>
          {subtitle && <p className="truncate text-xs font-medium text-muted-foreground">{subtitle}</p>}
        </div>
      </div>
      <div className="flex max-w-full min-w-0 flex-wrap items-center gap-2">{children}</div>
    </header>
  );
}

/** Banner under the header: a dismissible error, or a standing setup warning. */
export function StudioBanner({ message, onDismiss }: { message: string; onDismiss?: () => void }) {
  return (
    <div className="flex shrink-0 items-center gap-2 p-2.5">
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
