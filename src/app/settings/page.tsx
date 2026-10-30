"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { VOICE_OPTIONS } from "@/lib/voices";

type SettingsShape = {
  baseUrl: string;
  apiKey: string;
  model: string;
  visionCapable: boolean;
  toolCapable: boolean;
  ttsVoice: string;
  rssFeeds: string[];
};

export default function SettingsPage() {
  const [s, setS] = useState<SettingsShape | null>(null);
  const [models, setModels] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [gmailStatus, setGmailStatus] = useState<"loading" | "connected" | "disconnected" | "error" | "unconfigured">("loading");

  useEffect(() => {
    fetch("/api/settings")
      .then((r) => (r.ok ? r.json() : null))
      .then(setS)
      .catch(() => setMessage("Failed to load settings"));
    fetch("/api/gmail/auth")
      .then(async (r) => {
        if (!r.ok) {
          const body = (await r.json().catch(() => null)) as { error?: string } | null;
          return body?.error?.includes("not configured") ? "unconfigured" : "error";
        }
        const body = (await r.json()) as { connected: boolean };
        return body.connected ? "connected" : "disconnected";
      })
      .catch(() => "error")
      .then((v) => setGmailStatus(v as typeof gmailStatus));
  }, []);

  function patch(p: Partial<SettingsShape>) {
    setS((prev) => (prev ? { ...prev, ...p } : prev));
  }

  async function fetchModels() {
    if (!s?.baseUrl || !s?.apiKey) {
      setMessage("Enter base URL and API key first");
      return;
    }
    setMessage("Fetching models…");
    const res = await fetch(
      `/api/models?baseUrl=${encodeURIComponent(s.baseUrl)}&apiKey=${encodeURIComponent(s.apiKey)}`,
    );
    const body = (await res.json().catch(() => null)) as { models?: string[]; error?: string } | null;
    if (body?.models) {
      setModels(body.models);
      setMessage(`Found ${body.models.length} models`);
    } else {
      setModels([]);
      setMessage(body?.error ?? "Failed to list models — you can type the model ID manually");
    }
  }

  async function save() {
    if (!s) return;
    setSaving(true);
    setMessage("");
    const res = await fetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(s),
    });
    setSaving(false);
    setMessage(res.ok ? "Saved ✓" : "Save failed");
  }

  async function connectGmail() {
    const res = await fetch("/api/gmail/auth");
    const body = (await res.json().catch(() => null)) as { authUrl?: string; error?: string } | null;
    if (body?.authUrl) window.location.href = body.authUrl;
    else setMessage(body?.error ?? "Gmail connection failed");
  }

  if (!s) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-zinc-400">
        Loading settings…
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-2xl space-y-6 px-4 py-8">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold tracking-widest text-sky-400">SETTINGS</h1>
        <Link href="/" className="text-sm text-zinc-400 hover:text-zinc-200">
          ← Back to chat
        </Link>
      </div>

      <section className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5">
        <h2 className="text-sm font-medium text-zinc-300">AI provider (any OpenAI-compatible API)</h2>
        <label className="block text-xs text-zinc-400">
          Base URL
          <input
            value={s.baseUrl}
            onChange={(e) => patch({ baseUrl: e.target.value })}
            placeholder="https://api.openai.com/v1  ·  https://openrouter.ai/api/v1  ·  http://localhost:11434/v1"
            className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm outline-none focus:border-sky-500"
          />
        </label>
        <label className="block text-xs text-zinc-400">
          API key
          <input
            type="password"
            value={s.apiKey}
            onChange={(e) => patch({ apiKey: e.target.value })}
            placeholder="sk-…"
            className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm outline-none focus:border-sky-500"
          />
        </label>
        <div className="flex items-center gap-2">
          <button
            onClick={fetchModels}
            className="rounded-lg border border-zinc-700 px-3 py-1.5 text-xs hover:bg-zinc-800"
          >
            Fetch /models
          </button>
          {s.model && <span className="text-xs text-emerald-400">Current: {s.model}</span>}
        </div>
        {models.length > 0 ? (
          <label className="block text-xs text-zinc-400">
            Model
            <select
              value={s.model}
              onChange={(e) => patch({ model: e.target.value })}
              className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm outline-none focus:border-sky-500"
            >
              <option value="">— select a model —</option>
              {models.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <label className="block text-xs text-zinc-400">
            Model ID (manual)
            <input
              value={s.model}
              onChange={(e) => patch({ model: e.target.value })}
              placeholder="gpt-4o-mini"
              className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm outline-none focus:border-sky-500"
            />
          </label>
        )}
        <div className="flex gap-6 pt-1">
          <label className="flex items-center gap-2 text-xs text-zinc-300">
            <input
              type="checkbox"
              checked={s.visionCapable}
              onChange={(e) => patch({ visionCapable: e.target.checked })}
            />
            Model can see images
          </label>
          <label className="flex items-center gap-2 text-xs text-zinc-300">
            <input
              type="checkbox"
              checked={s.toolCapable}
              onChange={(e) => patch({ toolCapable: e.target.checked })}
            />
            Model supports tools
          </label>
        </div>
      </section>

      <section className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5">
        <h2 className="text-sm font-medium text-zinc-300">Voice</h2>
        <label className="block text-xs text-zinc-400">
          TTS voice (Edge neural voices, free)
          <select
            value={s.ttsVoice}
            onChange={(e) => patch({ ttsVoice: e.target.value })}
            className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm outline-none focus:border-sky-500"
          >
            {VOICE_OPTIONS.map((v) => (
              <option key={v.value} value={v.value}>
                {v.label}
              </option>
            ))}
          </select>
        </label>
      </section>

      <section className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5">
        <h2 className="text-sm font-medium text-zinc-300">News feeds (RSS, one per line)</h2>
        <textarea
          value={s.rssFeeds.join("\n")}
          onChange={(e) => patch({ rssFeeds: e.target.value.split("\n") })}
          rows={5}
          className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 font-mono text-xs outline-none focus:border-sky-500"
        />
      </section>

      <section className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5">
        <h2 className="text-sm font-medium text-zinc-300">Gmail</h2>
        <p className="text-xs text-zinc-500">
          {gmailStatus === "connected" && "Connected ✓ — JARVIS can read your inbox and create drafts."}
          {gmailStatus === "disconnected" && "Not connected yet."}
          {gmailStatus === "unconfigured" &&
            "Requires GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET in .env.local (see README)."}
          {gmailStatus === "loading" && "Checking…"}
          {gmailStatus === "error" && "Status unknown — check server logs."}
        </p>
        {gmailStatus !== "connected" && gmailStatus !== "unconfigured" && (
          <button
            onClick={connectGmail}
            className="rounded-lg bg-sky-500 px-4 py-2 text-xs font-medium text-zinc-950 hover:bg-sky-400"
          >
            Connect Gmail
          </button>
        )}
      </section>

      <div className="sticky bottom-4 flex items-center gap-3">
        <button
          onClick={save}
          disabled={saving}
          className="rounded-xl bg-sky-500 px-6 py-2.5 text-sm font-medium text-zinc-950 hover:bg-sky-400 disabled:opacity-50"
        >
          {saving ? "Saving…" : "Save settings"}
        </button>
        {message && <span className="text-xs text-zinc-400">{message}</span>}
      </div>
    </div>
  );
}
