"use client";

import { useCallback, useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { api } from "@/components/chat/parity/kit";
import { Field, Hint, IconButton, List, ListRow, SectionCard, Status, SubHeading } from "@/components/shared/kit";
import { Option, SelectMenu } from "@/components/shared/select-menu";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";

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

const EMPTY_FORM = { name: "", url: "", transport: "http", header: "", writeTools: "*" };

/** Remote MCP servers: list, enable, OAuth, remove, add. */
export function McpSection() {
  const [servers, setServers] = useState<Mcp[]>([]);
  const [form, setForm] = useState(EMPTY_FORM);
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

  /** Run a request, then refresh the list; failures land in the status line. */
  async function act(fallback: string, fn: () => Promise<unknown>) {
    try {
      await fn();
      await reload();
    } catch (e) {
      setStatus(e instanceof Error ? e.message : fallback);
    }
  }

  function add() {
    const headers: Record<string, string> = {};
    if (form.header.includes(":")) {
      const [k, ...v] = form.header.split(":");
      headers[k.trim()] = v.join(":").trim();
    }
    return act("Add failed", async () => {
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
      setForm(EMPTY_FORM);
      setStatus("Added.");
    });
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
    <SectionCard
      title="MCP servers"
      description="Connect remote MCP servers (HTTP or SSE). Their tools become available to JARVIS. Tools you list as “write tools” need your approval in chat before they run."
    >
      {servers.length === 0 ? (
        <Hint>No MCP servers.</Hint>
      ) : (
        <List>
          {servers.map((m) => (
            <ListRow key={m.id} className="flex-wrap">
              <div className="min-w-0 flex-1 basis-40">
                <p className="truncate">{m.name}</p>
                <Hint className="break-all">
                  {m.url} · {m.transport}
                  {m.oauthConnected ? " · OAuth connected" : ""}
                  {m.writeTools.length ? ` · approval: ${m.writeTools.join(", ")}` : ""}
                </Hint>
              </div>
              <Switch
                aria-label={`Enable ${m.name}`}
                checked={m.enabled}
                onCheckedChange={(enabled) => void act("Update failed", () => api("/api/mcp", { method: "PATCH", json: { id: m.id, enabled } }))}
              />
              <Button variant="secondary" size="sm" onClick={() => void connect(m)}>
                {m.oauthConnected ? "Re-auth" : "OAuth"}
              </Button>
              <IconButton
                label={`Remove ${m.name}`}
                onClick={() => void act("Remove failed", () => api(`/api/mcp?id=${m.id}`, { method: "DELETE" }))}
              >
                <Trash2 aria-hidden />
              </IconButton>
            </ListRow>
          ))}
        </List>
      )}

      <Separator />
      <SubHeading>Add a server</SubHeading>
      <Field label="Name">
        {(id) => (
          <Input id={id} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. github" autoComplete="off" />
        )}
      </Field>
      <Field label="URL">
        {(id) => (
          <Input
            id={id}
            value={form.url}
            onChange={(e) => setForm({ ...form, url: e.target.value })}
            placeholder="https://example.com/mcp"
            autoComplete="off"
          />
        )}
      </Field>
      <Field label="Transport">
        {(id) => (
          <SelectMenu id={id} value={form.transport} onChange={(transport) => setForm({ ...form, transport })} className="w-full">
            <Option value="http">Streamable HTTP</Option>
            <Option value="sse">SSE</Option>
          </SelectMenu>
        )}
      </Field>
      <Field label="Header (optional)" hint="e.g. Authorization: Bearer …">
        {(id) => (
          <Input id={id} type="password" value={form.header} onChange={(e) => setForm({ ...form, header: e.target.value })} autoComplete="off" />
        )}
      </Field>
      <Field label="Tools needing approval" hint="* = all, the safe default; or list names separated by commas.">
        {(id) => <Input id={id} value={form.writeTools} onChange={(e) => setForm({ ...form, writeTools: e.target.value })} autoComplete="off" />}
      </Field>
      <Button disabled={!form.name || !form.url} onClick={() => void add()} className="self-start">
        Add server
      </Button>
      <Status>{status}</Status>
    </SectionCard>
  );
}
