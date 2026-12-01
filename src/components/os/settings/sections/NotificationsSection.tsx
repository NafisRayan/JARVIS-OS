"use client";

import { useEffect, useState } from "react";
import { Card, Hint, Pill, Status } from "../fields";
import { JSON_HEADERS, errorText, isAbort, readJson } from "./api";

function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const b64 = (base64 + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(b64);
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

/** Web Push (VAPID): subscribe this device and send a test notification. */
export function NotificationsSection() {
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");

  useEffect(() => {
    const ctrl = new AbortController();
    fetch("/api/push", { signal: ctrl.signal })
      .then(async (res) => setPublicKey((await readJson<{ publicKey?: string }>(res))?.publicKey ?? ""))
      .catch((err: unknown) => {
        if (!isAbort(err)) setPublicKey("");
      });
    return () => ctrl.abort();
  }, []);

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
    <Card title="Notifications">
      <Hint>
        Web Push (free, VAPID) — scheduled agents notify this device when a report is ready. Requires the installed app
        or a service worker (production build).
      </Hint>
      <p className="mt-5 font-os-mono text-[11px] tracking-[0.05em] text-os-grey-2">
        SERVER: {publicKey === null ? "CHECKING…" : publicKey ? "VAPID KEY READY" : "NOT CONFIGURED"}
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Pill variant="primary" onClick={() => void enable()} disabled={busy}>
          ENABLE ON THIS DEVICE
        </Pill>
        <Pill onClick={() => void test()} disabled={busy}>
          SEND TEST
        </Pill>
      </div>
      <Status>{status}</Status>
    </Card>
  );
}
