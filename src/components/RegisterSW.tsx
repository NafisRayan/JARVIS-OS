"use client";

import { useEffect } from "react";

/**
 * Registers /sw.js on load — production only, never on localhost, so the dev
 * server is unaffected by a stale service worker. When an updated worker
 * activates (it calls skipWaiting itself), reload to pick it up.
 */
export default function RegisterSW() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (!("serviceWorker" in navigator)) return;
    const host = window.location.hostname;
    if (host === "localhost" || host === "127.0.0.1" || host === "[::1]") return;

    navigator.serviceWorker
      .register("/sw.js")
      .then((registration) => {
        registration.addEventListener("updatefound", () => {
          const worker = registration.installing;
          worker?.addEventListener("statechange", () => {
            // Only reload for a genuine update, not the very first install.
            if (worker.state === "activated" && navigator.serviceWorker.controller) {
              window.location.reload();
            }
          });
        });
      })
      .catch(() => {
        // SW registration is best-effort; the app works without it.
      });
  }, []);

  return null;
}
