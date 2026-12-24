"use client";

import { useCallback, useEffect, useState } from "react";
import { Pencil } from "lucide-react";
import { api } from "@/components/chat/parity/kit";
import { useConfirm } from "@/components/shared/confirm";
import { Hint, IconButton, List, ListRow, SectionCard, Status } from "@/components/shared/kit";
import { Button } from "@/components/ui/button";

type Device = { id: number; name: string; ua: string; lastSeen: string; createdAt: string };
type Pairing = { code: string; url: string; qrSvg: string; expiresAt: string };

/** Paired devices + QR pairing. */
export function DevicesSection() {
  const confirm = useConfirm();
  const [devices, setDevices] = useState<Device[]>([]);
  const [current, setCurrent] = useState<number | null>(null);
  const [pair, setPair] = useState<Pairing | null>(null);
  const [status, setStatus] = useState("");
  const reload = useCallback(async () => {
    const r = await api<{ devices: Device[]; currentDeviceId: number | null }>("/api/devices").catch(() => ({ devices: [], currentDeviceId: null }));
    setDevices(r.devices);
    setCurrent(r.currentDeviceId);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- mount-time fetch / external sync
    void reload();
  }, [reload]);
  useEffect(() => {
    if (!pair) return;
    const t = window.setTimeout(() => {
      setPair(null);
      void reload();
    }, Math.max(0, new Date(pair.expiresAt).getTime() - Date.now()));
    return () => window.clearTimeout(t);
  }, [pair, reload]);

  async function revoke(d: Device) {
    if (!(await confirm({ title: "Revoke device?", body: `“${d.name}” will be signed out immediately.`, confirmLabel: "Revoke", danger: true }))) return;
    await api(`/api/devices?id=${d.id}`, { method: "DELETE" }).catch(() => {});
    await reload();
  }
  async function rename(d: Device) {
    const name = await confirm({ title: "Device name", input: { initial: d.name } });
    if (name) await api("/api/devices", { method: "PATCH", json: { id: d.id, name } }).then(reload).catch(() => {});
  }

  return (
    <SectionCard
      title="Devices"
      description="Pair your phone or another computer with a QR code. Each paired device has its own sign-in you can revoke here."
    >
      {pair ? (
        <div className="flex flex-col items-center gap-3">
          {/* White in both themes: scanners need a light quiet zone around the code. */}
          <div className="w-48 rounded-lg bg-primary p-2.5" dangerouslySetInnerHTML={{ __html: pair.qrSvg }} />
          <code className="font-mono text-2xl">{pair.code}</code>
          <Hint className="break-all">{pair.url}</Hint>
          <Hint>Expires in 2 minutes · single use</Hint>
        </div>
      ) : (
        <Button
          className="self-start"
          onClick={() =>
            void api<Pairing>("/api/devices", { method: "POST" })
              .then(setPair)
              .catch((e: Error) => setStatus(e.message))
          }
        >
          Pair a device
        </Button>
      )}
      <List>
        <ListRow>Main device (passphrase / passkey){current === null ? " · this device" : ""}</ListRow>
        {devices.map((d) => (
          <ListRow key={d.id}>
            <div className="min-w-0 flex-1">
              <p className="truncate">
                {d.name}
                {current === d.id ? " · this device" : ""}
              </p>
              <Hint>Last seen {new Date(d.lastSeen).toLocaleString()}</Hint>
            </div>
            <IconButton label={`Rename ${d.name}`} onClick={() => void rename(d)}>
              <Pencil aria-hidden />
            </IconButton>
            <Button variant="secondary" size="sm" aria-label={`Revoke ${d.name}`} onClick={() => void revoke(d)}>
              Revoke
            </Button>
          </ListRow>
        ))}
      </List>
      <Status>{status}</Status>
    </SectionCard>
  );
}
