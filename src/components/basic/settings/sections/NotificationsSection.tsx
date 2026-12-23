"use client";

import { BrandBtn, GhostBtn } from "../fields";

type Props = {
  message: string;
  onEnable: () => void;
  onTest: () => void;
};

/** Web Push subscription for scheduled-agent notifications. */
export function NotificationsSection({ message, onEnable, onTest }: Props) {
  return (
    <>
      <h2 className="text-sm font-medium text-foreground">Notifications</h2>
      <p className="text-xs text-muted">
        Web Push (free, VAPID) — scheduled agents notify this device when a report is ready.
        Requires the installed app or a service worker (production build).
      </p>
      <div className="flex flex-wrap gap-2">
        <BrandBtn onClick={onEnable}>Enable on this device</BrandBtn>
        <GhostBtn onClick={onTest}>Send test</GhostBtn>
      </div>
      {message && <p className="text-xs text-muted">{message}</p>}
    </>
  );
}
