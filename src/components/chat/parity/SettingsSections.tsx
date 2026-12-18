"use client";

import { useCallback, useEffect, useState } from "react";
import { startRegistration } from "@simplewebauthn/browser";
import { api, rowCls, saveSettings, type Kit } from "./kit";
import { LANGUAGES, useT } from "@/lib/i18n";
import { useConfirm } from "./ui";

type S = Record<string, unknown>;

function useSettings() {
  const [s, setS] = useState<S | null>(null);
  useEffect(() => {
    api<S>("/api/settings").then(setS).catch(() => setS({}));
  }, []);
  const patch = useCallback(async (p: S) => {
    setS((prev) => ({ ...(prev ?? {}), ...p }));
    try {
      await saveSettings(p);
      window.dispatchEvent(new CustomEvent("jarvis:settings", { detail: p }));
    } catch {
      /* surfaced by the next load */
    }
  }, []);
  return [s, patch] as const;
}

/* ---------------- 4.2 Search provider ---------------- */
export function SearchSection({ kit }: { kit: Kit }) {
  const { Card, Field, Select, TextInput, Hint } = kit;
  const [s, patch] = useSettings();
  const [key, setKey] = useState("");
  if (!s) return null;
  return (
    <Card title="Web search">
      <Hint>DuckDuckGo works without a key. Brave or Tavily are faster and more reliable with your own API key.</Hint>
      <Field label="PROVIDER">
        <Select value={String(s.searchProvider ?? "ddg")} onChange={(e) => void patch({ searchProvider: e.target.value })}>
          <option value="ddg">DuckDuckGo (free)</option>
          <option value="brave">Brave Search API</option>
          <option value="tavily">Tavily</option>
        </Select>
      </Field>
      {s.searchProvider !== "ddg" && (
        <Field label="API KEY">
          <TextInput
            type="password"
            value={key}
            placeholder={s.searchApiKeySet ? "•••••••• saved — type to replace" : "Paste key"}
            onChange={(e) => setKey(e.target.value)}
            onBlur={() => key && void patch({ searchApiKey: key }).then(() => setKey(""))}
          />
        </Field>
      )}
    </Card>
  );
}

/* ---------------- 5.1 Image studio settings ---------------- */
export function ImageStudioSettings({ kit }: { kit: Kit }) {
  const { Card, Check, Hint } = kit;
  const [s, patch] = useSettings();
  if (!s) return null;
  return (
    <Card title="Image studio">
      <Hint>Prompt enhancement rewrites short ideas into detailed prompts (model mode). The safety filter blocks harmful image requests.</Hint>
      <div className="mt-4 flex flex-col gap-3">
        <Check label="Enhance prompts" checked={s.imageEnhance !== false} onChange={(e) => void patch({ imageEnhance: e.target.checked })} />
        <Check label="Content safety filter" checked={s.imageSafety !== false} onChange={(e) => void patch({ imageSafety: e.target.checked })} />
      </div>
    </Card>
  );
}

/* ---------------- 5.3 Voice input ---------------- */
export const STT_LANGUAGES: Array<[string, string]> = [
  ["en", "English"], ["bn", "Bangla"], ["hi", "Hindi"], ["ur", "Urdu"], ["ar", "Arabic"], ["es", "Spanish"],
  ["fr", "French"], ["de", "German"], ["it", "Italian"], ["pt", "Portuguese"], ["ru", "Russian"], ["ja", "Japanese"],
  ["ko", "Korean"], ["zh", "Chinese"], ["tr", "Turkish"], ["id", "Indonesian"],
];

export function VoiceInputSection({ kit }: { kit: Kit }) {
  const { Card, Field, Select, Hint } = kit;
  const [s, patch] = useSettings();
  if (!s) return null;
  return (
    <Card title="Voice input">
      <Hint>On-device Whisper runs in your browser. Larger models are more accurate but slower to load.</Hint>
      <Field label="WHISPER MODEL">
        <Select value={String(s.sttModel ?? "whisper-base")} onChange={(e) => void patch({ sttModel: e.target.value })}>
          <option value="whisper-tiny">Tiny (~40 MB, fastest)</option>
          <option value="whisper-base">Base (~75 MB)</option>
          <option value="whisper-small">Small (~250 MB, most accurate)</option>
        </Select>
      </Field>
      <Field label="LANGUAGE">
        <Select
          value={String(s.sttLanguage ?? "en")}
          onChange={(e) => {
            try {
              localStorage.setItem("jarvis-stt-language", e.target.value);
            } catch {
              /* ignore */
            }
            void patch({ sttLanguage: e.target.value });
          }}
        >
          {STT_LANGUAGES.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="MIC MODE">
        <Select
          value={String(s.micMode ?? "auto")}
          onChange={(e) => {
            try {
              localStorage.setItem("jarvis-mic-mode", e.target.value);
            } catch {
              /* ignore */
            }
            void patch({ micMode: e.target.value });
          }}
        >
          <option value="hold">Hold to talk</option>
          <option value="tap">Tap to start / stop</option>
          <option value="auto">Auto — stops when you go quiet</option>
          <option value="handsfree">Hands-free — reopens after each reply</option>
        </Select>
      </Field>
    </Card>
  );
}

/* ---------------- 4.4 MCP servers ---------------- */
type Mcp = {
  id: number;
  name: string;
  transport: "http" | "sse";
  url: string;
  enabled: boolean;
  writeTools: string[];
  headerNames: string[];
  oauthConnected: boolean;
  oauthPending: boolean;
};

export function McpSection({ kit }: { kit: Kit }) {
  const { Card, Field, TextInput, Select, Hint, Pill, List, Status, Check } = kit;
  const [servers, setServers] = useState<Mcp[]>([]);
  const [form, setForm] = useState({ name: "", url: "", transport: "http", header: "", writeTools: "*" });
  const [status, setStatus] = useState("");
  const reload = useCallback(async () => {
    setServers((await api<{ servers: Mcp[] }>("/api/mcp").catch(() => ({ servers: [] }))).servers);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- mount-time fetch / external sync
    void reload();
    const q = new URLSearchParams(window.location.search).get("mcp");
    if (q) setStatus(q === "connected" ? "MCP server connected." : `MCP OAuth: ${q}`);
  }, [reload]);

  async function add() {
    const headers: Record<string, string> = {};
    if (form.header.includes(":")) {
      const [k, ...v] = form.header.split(":");
      headers[k.trim()] = v.join(":").trim();
    }
    try {
      await api("/api/mcp", {
        method: "POST",
        json: {
          name: form.name,
          url: form.url,
          transport: form.transport,
          headers,
          writeTools: form.writeTools.split(",").map((s) => s.trim()).filter(Boolean),
        },
      });
      setForm({ name: "", url: "", transport: "http", header: "", writeTools: "*" });
      setStatus("Added.");
      await reload();
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Add failed");
    }
  }

  async function connect(m: Mcp) {
    try {
      const r = await api<{ authUrl?: string; authorized?: boolean }>(`/api/mcp/oauth/start?id=${m.id}`, { method: "POST" });
      if (r.authUrl) window.location.href = r.authUrl;
      else setStatus("Already authorized.");
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "OAuth failed");
    }
  }

  return (
    <Card title="MCP servers">
      <Hint>
        Connect remote MCP servers (HTTP or SSE). Their tools become available to JARVIS. Tools you list as “write tools” need your
        approval in chat before they run.
      </Hint>
      <List>
        {servers.length === 0 && <li className="px-4 py-3 text-sm opacity-60">No MCP servers.</li>}
        {servers.map((m) => (
          <li key={m.id} className={rowCls}>
            <span className="min-w-0">
              <span className="block truncate">{m.name}</span>
              <span className="block truncate text-xs opacity-60">
                {m.url} · {m.transport}
                {m.oauthConnected ? " · OAuth ✓" : ""}
                {m.writeTools.length ? ` · approval: ${m.writeTools.join(", ")}` : ""}
              </span>
            </span>
            <span className="flex shrink-0 items-center gap-2">
              <Check
                label="On"
                checked={m.enabled}
                onChange={(e) => void api("/api/mcp", { method: "PATCH", json: { id: m.id, enabled: e.target.checked } }).then(reload)}
              />
              <Pill onClick={() => void connect(m)}>{m.oauthConnected ? "Re-auth" : "OAuth"}</Pill>
              <Pill onClick={() => void api(`/api/mcp?id=${m.id}`, { method: "DELETE" }).then(reload)}>Remove</Pill>
            </span>
          </li>
        ))}
      </List>
      <Field label="NAME">
        <TextInput value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. github" />
      </Field>
      <Field label="URL">
        <TextInput value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://example.com/mcp" />
      </Field>
      <Field label="TRANSPORT">
        <Select value={form.transport} onChange={(e) => setForm({ ...form, transport: e.target.value })}>
          <option value="http">Streamable HTTP</option>
          <option value="sse">SSE</option>
        </Select>
      </Field>
      <Field label="HEADER (OPTIONAL, e.g. Authorization: Bearer …)">
        <TextInput type="password" value={form.header} onChange={(e) => setForm({ ...form, header: e.target.value })} />
      </Field>
      <Field label="TOOLS NEEDING APPROVAL (* = ALL, THE SAFE DEFAULT; OR LIST NAMES)">
        <TextInput value={form.writeTools} onChange={(e) => setForm({ ...form, writeTools: e.target.value })} />
      </Field>
      <div className="mt-4">
        <Pill variant="primary" disabled={!form.name || !form.url} onClick={() => void add()}>
          Add server
        </Pill>
      </div>
      <Status>{status}</Status>
    </Card>
  );
}

/* ---------------- 7.1 Devices + QR pairing ---------------- */
type Device = { id: number; name: string; ua: string; lastSeen: string; createdAt: string };

export function DevicesSection({ kit }: { kit: Kit }) {
  const { Card, Hint, Pill, List, Status } = kit;
  const confirm = useConfirm();
  const [devices, setDevices] = useState<Device[]>([]);
  const [current, setCurrent] = useState<number | null>(null);
  const [pair, setPair] = useState<{ code: string; url: string; qrSvg: string; expiresAt: string } | null>(null);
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
    <Card title="Devices">
      <Hint>Pair your phone or another computer with a QR code. Each paired device has its own sign-in you can revoke here.</Hint>
      {pair ? (
        <div className="mt-5 flex flex-col items-center gap-3">
          <div className="w-48 rounded-xl bg-white p-2" dangerouslySetInnerHTML={{ __html: pair.qrSvg }} />
          <span className="font-mono text-2xl tracking-[0.3em]">{pair.code}</span>
          <span className="text-xs break-all opacity-60">{pair.url}</span>
          <span className="text-xs opacity-60">Expires in 2 minutes · single use</span>
        </div>
      ) : (
        <div className="mt-4">
          <Pill
            variant="primary"
            onClick={() =>
              void api<{ code: string; url: string; qrSvg: string; expiresAt: string }>("/api/devices", { method: "POST" })
                .then(setPair)
                .catch((e: Error) => setStatus(e.message))
            }
          >
            Pair a device
          </Pill>
        </div>
      )}
      <List>
        <li className={rowCls}>
          <span>Main device (passphrase / passkey){current === null ? " · this device" : ""}</span>
        </li>
        {devices.map((d) => (
          <li key={d.id} className={rowCls}>
            <span className="min-w-0">
              <span className="block truncate">
                {d.name}
                {current === d.id ? " · this device" : ""}
              </span>
              <span className="block text-xs opacity-60">last seen {new Date(d.lastSeen).toLocaleString()}</span>
            </span>
            <span className="flex gap-2">
              <Pill onClick={() => void rename(d)}>Rename</Pill>
              <Pill onClick={() => void revoke(d)}>Revoke</Pill>
            </span>
          </li>
        ))}
      </List>
      <Status>{status}</Status>
    </Card>
  );
}

/* ---------------- 8.1/8.2 Security ---------------- */
type Cred = { id: string; name: string; createdAt: string };

export function SecuritySection({ kit }: { kit: Kit }) {
  const { Card, Field, Select, Hint, Pill, List, Status } = kit;
  const confirm = useConfirm();
  const [s, patch] = useSettings();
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
    <Card title="Security">
      <Hint>
        Five wrong passphrases lock sign-in for a minute (doubling up to an hour). API keys are encrypted at rest — set
        JARVIS_SECRET_KEY in production.
      </Hint>
      <Field label="LOCK AFTER IDLE">
        <Select value={String(s?.idleLockMinutes ?? 0)} onChange={(e) => void patch({ idleLockMinutes: Number(e.target.value) })}>
          <option value="0">Never</option>
          <option value="5">5 minutes</option>
          <option value="15">15 minutes</option>
          <option value="60">1 hour</option>
        </Select>
      </Field>
      <List>
        {creds.length === 0 && <li className="px-4 py-3 text-sm opacity-60">No passkeys.</li>}
        {creds.map((c) => (
          <li key={c.id} className={rowCls}>
            <span className="truncate">🔑 {c.name}</span>
            <Pill
              onClick={() =>
                void api(`/api/auth/webauthn/remove?id=${encodeURIComponent(c.id)}`, { method: "DELETE" }).then(reload).catch(() => {})
              }
            >
              Remove
            </Pill>
          </li>
        ))}
      </List>
      <div className="mt-4">
        <Pill variant="primary" onClick={() => void addPasskey()}>
          Add passkey (fingerprint / Windows Hello)
        </Pill>
      </div>
      <Status>{status}</Status>
    </Card>
  );
}

/* ---------------- 8.3 Diagnostics ---------------- */
type Diag = {
  app: { name: string; version: string; commit: string | null };
  runtime: Record<string, unknown>;
  provider: { name: string; model: string; health: { ok: boolean; latencyMs: number; error?: string } };
  lastCron: string | null;
  logs: Array<{ at: string; level: string; msg: string }>;
};

function clientInfo() {
  return {
    userAgent: navigator.userAgent,
    screen: `${screen.width}x${screen.height}@${window.devicePixelRatio}`,
    language: navigator.language,
    online: navigator.onLine,
    memoryGB: (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? null,
  };
}

export function DiagnosticsSection({ kit }: { kit: Kit }) {
  const { Card, Hint, Pill } = kit;
  const [d, setD] = useState<Diag | null>(null);
  const [err, setErr] = useState("");
  const load = useCallback(() => {
    api<Diag>("/api/diagnostics").then(setD).catch((e: Error) => setErr(e.message));
  }, []);
  useEffect(load, [load]);

  function download() {
    if (!d) return;
    const blob = new Blob([JSON.stringify({ ...d, client: clientInfo(), at: new Date().toISOString() }, null, 2)], {
      type: "application/json",
    });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `jarvis-problem-report-${Date.now()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  return (
    <Card title="Diagnostics">
      {err && <Hint>{err}</Hint>}
      {d && (
        <div className="grid gap-1 font-mono text-xs opacity-80">
          <span>
            {d.app.name} {d.app.version} {d.app.commit ? `(${d.app.commit})` : ""}
          </span>
          <span>
            Node {String(d.runtime.node)} · {String(d.runtime.platform)} · {String(d.runtime.memoryGB)} GB · DB {String(d.runtime.db)} (
            {Math.round(Number(d.runtime.dbBytes) / 1024)} KB)
          </span>
          <span>
            Provider {d.provider.name} ({d.provider.model}) — {d.provider.health.ok ? `OK ${d.provider.health.latencyMs} ms` : `✗ ${d.provider.health.error}`}
          </span>
          <span>Last scheduled run: {d.lastCron ?? "never"}</span>
          <span>
            This device: {clientInfo().screen} · {clientInfo().language} · {clientInfo().online ? "online" : "offline"}
          </span>
        </div>
      )}
      {d && (
        <pre className="mt-4 max-h-64 overflow-auto rounded-lg border border-white/10 p-3 text-[11px] whitespace-pre-wrap opacity-70">
          {d.logs.length ? d.logs.map((l) => `${l.at.slice(11, 19)} ${l.level.toUpperCase()} ${l.msg}`).join("\n") : "No log lines yet."}
        </pre>
      )}
      <div className="mt-4 flex gap-2">
        <Pill onClick={load}>Refresh</Pill>
        <Pill variant="primary" disabled={!d} onClick={download}>
          Download problem report
        </Pill>
      </div>
    </Card>
  );
}

/* ---------------- 8.4 Storage ---------------- */
type Storage = { tables: Array<{ table: string; rows: number; bytes: number }>; orphans: { chunks: number; images: number; videos: number } };

const fmtBytes = (b: number) => (b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.round(b / 1024)} KB`);

export function StorageSection({ kit }: { kit: Kit }) {
  const { Card, Hint, Pill, List, Status } = kit;
  const confirm = useConfirm();
  const [st, setSt] = useState<Storage | null>(null);
  const [status, setStatus] = useState("");
  const load = useCallback(() => {
    api<Storage>("/api/storage").then(setSt).catch(() => setSt(null));
  }, []);
  useEffect(load, [load]);
  const orphans = st ? st.orphans.chunks : 0;

  async function clean() {
    if (!st) return;
    if (
      !(await confirm({
        title: "Clean up storage?",
        body: `Delete ${st.orphans.chunks} orphaned knowledge chunks (from documents that no longer exist) and expired inbox items? This cannot be undone. Gallery images and videos are never deleted here.`,
        confirmLabel: "Delete",
        danger: true,
      }))
    )
      return;
    const r = await api<{ deleted: Record<string, number> }>("/api/storage", { method: "DELETE" }).catch(() => null);
    setStatus(r ? `Deleted ${Object.entries(r.deleted).map(([k, v]) => `${v} ${k}`).join(", ")}` : "Cleanup failed");
    load();
  }

  return (
    <Card title="Storage">
      <Hint>What JARVIS stores, and cleanup for media nothing refers to anymore.</Hint>
      <List>
        {st?.tables.map((t) => (
          <li key={t.table} className={rowCls}>
            <span className="font-mono text-xs">{t.table}</span>
            <span className="text-xs opacity-70">
              {t.rows} rows · {fmtBytes(t.bytes)}
            </span>
          </li>
        ))}
      </List>
      <div className="mt-4 flex items-center gap-3">
        <Pill disabled={!orphans} onClick={() => void clean()}>
          Clean up {orphans} orphaned chunk{orphans === 1 ? "" : "s"}
        </Pill>
      </div>
      <Status>{status}</Status>
    </Card>
  );
}

/* ---------------- 9.1/9.2 Appearance & language ---------------- */
export function AppearanceSection({ kit }: { kit: Kit }) {
  const { Card, Field, Select, Hint } = kit;
  const [s, patch] = useSettings();
  const t = useT();
  if (!s) return null;
  return (
    <Card title={t("settings.appearance")}>
      <Hint>{t("settings.appearanceHint")}</Hint>
      <Field label={t("settings.theme").toUpperCase()}>
        <Select
          value={String(s.theme ?? "dark")}
          onChange={(e) => {
            void patch({ theme: e.target.value });
            window.dispatchEvent(new CustomEvent("jarvis:theme", { detail: e.target.value }));
          }}
        >
          <option value="dark">{t("theme.dark")}</option>
          <option value="light">{t("theme.light")}</option>
          <option value="system">{t("theme.system")}</option>
        </Select>
      </Field>
      <Field label={t("settings.language").toUpperCase()}>
        <Select
          value={String(s.uiLanguage ?? "en")}
          onChange={(e) => {
            void patch({ uiLanguage: e.target.value });
            window.dispatchEvent(new CustomEvent("jarvis:lang", { detail: e.target.value }));
          }}
        >
          {LANGUAGES.map((l) => (
            <option key={l.code} value={l.code}>
              {l.native}
            </option>
          ))}
        </Select>
      </Field>
    </Card>
  );
}
