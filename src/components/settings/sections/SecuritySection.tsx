"use client";

import { useCallback, useEffect, useState } from "react";
import { startRegistration } from "@simplewebauthn/browser";
import { KeyRound, Trash2 } from "lucide-react";
import { api } from "@/components/chat/parity/kit";
import { useConfirm } from "@/components/shared/confirm";
import { Field, Hint, IconButton, List, ListRow, SectionCard, Status, SubHeading } from "@/components/shared/kit";
import { Option, SelectMenu } from "@/components/shared/select-menu";
import { Button } from "@/components/ui/button";
import type { SettingsForm } from "../use-settings-form";

type Cred = { id: string; name: string; createdAt: string };

/** Idle lock + passkeys. */
export function SecuritySection({ form: { values, patch } }: { form: SettingsForm }) {
  const confirm = useConfirm();
  const [creds, setCreds] = useState<Cred[]>([]);
  const [status, setStatus] = useState("");
  const reload = useCallback(async () => {
    setCreds((await api<{ credentials: Cred[] }>("/api/auth/webauthn/list").catch(() => ({ credentials: [] }))).credentials);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- mount-time fetch / external sync
    void reload();
  }, [reload]);

  async function addPasskey() {
    try {
      const options = await api<Parameters<typeof startRegistration>[0]["optionsJSON"]>("/api/auth/webauthn/register-options", { method: "POST" });
      const response = await startRegistration({ optionsJSON: options });
      const name = (await confirm({ title: "Name this passkey", input: { initial: "This device" } })) ?? "Passkey";
      await api("/api/auth/webauthn/register-verify", { method: "POST", json: { response, name } });
      setStatus("Passkey added. You can now unlock with fingerprint / Windows Hello.");
      await reload();
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Passkey setup failed");
    }
  }

  return (
    <SectionCard
      title="Security"
      description="Five wrong passphrases lock sign-in for a minute (doubling up to an hour). API keys are encrypted at rest — set JARVIS_SECRET_KEY in production."
    >
      <Field label="Lock after idle">
        {(id) => (
          <SelectMenu id={id} value={String(values.idleLockMinutes)} onChange={(v) => void patch({ idleLockMinutes: Number(v) })} className="w-full">
            <Option value="0">Never</Option>
            <Option value="5">5 minutes</Option>
            <Option value="15">15 minutes</Option>
            <Option value="60">1 hour</Option>
          </SelectMenu>
        )}
      </Field>
      <SubHeading>Passkeys</SubHeading>
      {creds.length === 0 ? (
        <Hint>No passkeys.</Hint>
      ) : (
        <List>
          {creds.map((c) => (
            <ListRow key={c.id}>
              <KeyRound aria-hidden className="size-4 shrink-0" />
              <span className="min-w-0 flex-1 truncate">{c.name}</span>
              <IconButton
                label={`Remove passkey ${c.name}`}
                onClick={() =>
                  void api(`/api/auth/webauthn/remove?id=${encodeURIComponent(c.id)}`, { method: "DELETE" }).then(reload).catch(() => {})
                }
              >
                <Trash2 aria-hidden />
              </IconButton>
            </ListRow>
          ))}
        </List>
      )}
      <Hint>Unlock with your fingerprint or Windows Hello.</Hint>
      <Button onClick={() => void addPasskey()} className="self-start">
        Add passkey
      </Button>
      <Status>{status}</Status>
    </SectionCard>
  );
}
