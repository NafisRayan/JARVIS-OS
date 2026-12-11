"use client";

import { btnBrand, btnGhost } from "../fields";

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
        <button onClick={onEnable} className={btnBrand}>
          Enable on this device
        </button>
        <button onClick={onTest} className={btnGhost}>
          Send test
        </button>
      </div>
      {message && <p className="text-xs text-muted">{message}</p>}
    </>
  );
}
