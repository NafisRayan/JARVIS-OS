"use client";

import { useState } from "react";
import { Hint, SectionCard, Status } from "@/components/shared/kit";
import { Button } from "@/components/ui/button";
import { JSON_HEADERS, errorText, readJson, useResource } from "../api";

function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const b64 = (base64 + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(b64);
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

const loadPushKey = async (signal?: AbortSignal) =>
  (await readJson<{ publicKey?: string }>(await fetch("/api/push", { signal })))?.publicKey ?? "";

/** The server's VAPID public key: null while loading, "" when not configured. */
export function usePushKey(active: boolean) {
  const { state, data, reload } = useResource(loadPushKey, active);
  return { publicKey: state.status === "error" ? "" : data, reload };
}

/** Web Push (VAPID): subscribe this device and send a test notification. */
export function NotificationsSection({ publicKey }: { publicKey: string | null }) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");

  async function enable() {
    setBusy(true);
    setStatus("");
    try {
      if (!("Notification" in window)) {
        setStatus("This browser does not support notifications");
        return;
      }
      if (!publicKey) {
        setStatus("Push not configured on the server yet");
        return;
      }
      if (!("serviceWorker" in navigator) || !(await navigator.serviceWorker.getRegistration())) {
        setStatus("Push requires the installed app / service worker (production build)");
        return;
      }
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setStatus("Notification permission denied");
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });
      const json = sub.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
      const res = await fetch("/api/push", {
        method: "POST",
        headers: JSON_HEADERS,
        body: JSON.stringify({ endpoint: json.endpoint, keys: { p256dh: json.keys?.p256dh, auth: json.keys?.auth } }),
      });
      setStatus(res.ok ? "Push enabled on this device" : errorText(await readJson<{ error?: string }>(res), "Subscribe failed"));
    } catch {
      setStatus("Push requires the installed app / service worker (production build)");
    } finally {
      setBusy(false);
    }
  }

  async function test() {
    setBusy(true);
    try {
      const res = await fetch("/api/push/test", { method: "POST" });
      const body = await readJson<{ sent?: number; error?: string }>(res);
      setStatus(res.ok ? `Sent to ${body?.sent ?? 0} device(s)` : errorText(body, "Test failed"));
    } catch {
      setStatus("Test failed — network error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <SectionCard
      title="Notifications"
      description="Web Push (free, VAPID) — scheduled agents notify this device when a report is ready. Requires the installed app or a service worker (production build)."
    >
      <Hint>Server: {publicKey === null ? "checking…" : publicKey ? "VAPID key ready" : "not configured"}</Hint>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => void enable()} disabled={busy}>
          Enable on this device
        </Button>
        <Button variant="secondary" onClick={() => void test()} disabled={busy}>
          Send test
        </Button>
      </div>
      <Status>{status}</Status>
    </SectionCard>
  );
}
