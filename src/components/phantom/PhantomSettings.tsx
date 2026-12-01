"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { VOICE_OPTIONS } from "@/lib/voices";

type SettingsShape = {
  baseUrl: string;
  apiKey: string;
  model: string;
  visionCapable: boolean;
  toolCapable: boolean;
  codeExecution: boolean;
  ttsVoice: string;
  sttApiKey: string;
  location: string;
  embeddingsModel: string;
  imageMode: string;
  imageModel: string;
  videoModel: string;
};

export default function PhantomSettings({ portalTarget }: { portalTarget?: HTMLElement | null }) {
  const [form, setForm] = useState<SettingsShape | null>(null);
  const [models, setModels] = useState<string[] | null>(null);
  const [modelQuery, setModelQuery] = useState("");
  const [status, setStatus] = useState("");
  const [saving, setSaving] = useState(false);
  const [fetching, setFetching] = useState(false);
  const [loading, setLoading] = useState(true);
  const pillIndRef = useRef<HTMLSpanElement>(null);

  // load current settings from the API (self-contained: no server props needed)
  useEffect(() => {
    let cancelled = false;
    fetch("/api/settings")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((s) => {
        if (cancelled) return;
        setForm({
          baseUrl: s.baseUrl ?? "",
          apiKey: s.apiKey ?? "",
          model: s.model ?? "",
          visionCapable: !!s.visionCapable,
          toolCapable: s.toolCapable !== false,
          codeExecution: !!s.codeExecution,
          ttsVoice: s.ttsVoice ?? "",
          sttApiKey: s.sttApiKey ?? "",
          location: s.location ?? "",
          embeddingsModel: s.embeddingsModel ?? "",
          imageMode: s.imageMode === "model" ? "model" : "programmatic",
          imageModel: s.imageModel ?? "",
          videoModel: s.videoModel ?? "",
        });
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) {
          setLoading(false);
          setStatus("Failed to load settings");
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const set = <K extends keyof SettingsShape>(k: K, v: SettingsShape[K]) =>
    setForm((f) => (f ? { ...f, [k]: v } : f));

  // slide the white indicator under the active pill on mount (fonts settle → re-measure)
  useEffect(() => {
    const move = () => {
      const wrap = pillIndRef.current?.parentElement;
      const active = wrap?.querySelector("a.active") as HTMLElement | undefined;
      const ind = pillIndRef.current;
      if (wrap && active && ind) {
        ind.style.left = `${active.offsetLeft}px`;
        ind.style.width = `${active.offsetWidth}px`;
      }
    };
    move();
    const t = setTimeout(move, 120);
    return () => clearTimeout(t);
  }, []);

  async function save() {
    if (!form) return;
    setSaving(true);
    setStatus("");
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      setStatus(res.ok ? "Saved" : `Save failed (${res.status})`);
    } catch {
      setStatus("Save failed — network error");
    }
    setSaving(false);
  }

  async function fetchModels() {
    if (!form) return;
    setFetching(true);
    setStatus("");
    try {
      const res = await fetch(
        `/api/models?baseUrl=${encodeURIComponent(form.baseUrl)}&apiKey=${encodeURIComponent(form.apiKey)}`,
      );
      const json = (await res.json()) as { models?: string[]; error?: string };
      if (res.ok && json.models) {
        setModels(json.models);
        setStatus(`${json.models.length} models found`);
      } else {
        setStatus(json.error ?? "Failed to list models");
      }
    } catch {
      setStatus("Failed to list models");
    }
    setFetching(false);
  }

  async function pickModel(m: string) {
    const res = await fetch("/api/models", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: m }),
    });
    if (res.ok) {
      set("model", m);
      setStatus(`Model set: ${m}`);
    }
  }

  if (!form) {
    return (
      <div className="pset">
        <span className="mono" style={{ padding: "130px 44px", color: "#9a9a9a" }}>
          {loading ? "LOADING SETTINGS…" : "FAILED TO LOAD SETTINGS"}
        </span>
      </div>
    );
  }

  return (
    <div className="pset">
      <header className="pset-head">
        <div>
          <span className="mono pset-kicker">SYSTEM</span>
          <h1 className="pset-title">Settings</h1>
        </div>
        <nav className="pset-pillnav mono" aria-label="Views">
          <span className="pset-pillnav-ind" ref={pillIndRef} aria-hidden />
          {/* plain hash anchors — in-page view switch, same document */}
          <a href="#/work" className="pset-pillnav-a">Tools</a>
          <a href="#/about" className="pset-pillnav-a">Chat</a>
          <a href="#/settings" className="pset-pillnav-a active">Settings</a>
        </nav>
      </header>

      <section className="pset-card">
        <h2 className="pset-h2">AI provider (any OpenAI-compatible API)</h2>

        <label className="pset-label">Base URL</label>
        <input className="pset-input" value={form.baseUrl} onChange={(e) => set("baseUrl", e.target.value)} placeholder="https://openrouter.ai/api/v1" />

        <label className="pset-label">API key</label>
        <input className="pset-input" type="password" value={form.apiKey} onChange={(e) => set("apiKey", e.target.value)} placeholder="sk-…" />

        <div className="pset-row">
          <button className="cta-pill mono" onClick={fetchModels} disabled={fetching}>
            {fetching ? "FETCHING…" : "FETCH /MODELS"}
          </button>
          <span className="pset-current mono">CURRENT: {form.model || "NONE"}</span>
        </div>

        {models && (
          <div>
            <label className="pset-label">Search models</label>
            <input
              className="pset-input"
              placeholder="Filter by name…"
              value={modelQuery}
              onChange={(e) => setModelQuery(e.target.value)}
              autoComplete="off"
            />
            <div className="pset-models">
              {models
                .filter((m) => !modelQuery || m.toLowerCase().includes(modelQuery.toLowerCase()))
                .map((m) => (
                  <button key={m} className={`pset-model${m === form.model ? " active" : ""}`} onClick={() => pickModel(m)}>
                    {m}
                  </button>
                ))}
              {models.filter((m) => !modelQuery || m.toLowerCase().includes(modelQuery.toLowerCase())).length === 0 && (
                <div className="pset-model empty">No models match.</div>
              )}
            </div>
          </div>
        )}

        <label className="pset-label">Model ID (manual)</label>
        <input className="pset-input" value={form.model} onChange={(e) => set("model", e.target.value)} placeholder="provider/model-id" />

        <div className="pset-checks">
          <label><input type="checkbox" checked={form.visionCapable} onChange={(e) => set("visionCapable", e.target.checked)} /> Model can see images</label>
          <label><input type="checkbox" checked={form.toolCapable} onChange={(e) => set("toolCapable", e.target.checked)} /> Model supports tools</label>
          <label><input type="checkbox" checked={form.codeExecution} onChange={(e) => set("codeExecution", e.target.checked)} /> Allow code execution</label>
        </div>

        <label className="pset-label">Location (city — used for weather and briefings)</label>
        <input className="pset-input" value={form.location} onChange={(e) => set("location", e.target.value)} placeholder="Dhaka" />

        <label className="pset-label">Embeddings model (optional — semantic memory + document search; blank = keyword)</label>
        <input className="pset-input" value={form.embeddingsModel} onChange={(e) => set("embeddingsModel", e.target.value)} placeholder="text-embedding-3-small" />
      </section>

      <section className="pset-card">
        <h2 className="pset-h2">Image generation</h2>
        <div className="pset-radios">
          <label>
            <input type="radio" name="imageMode" checked={form.imageMode !== "model"} onChange={() => set("imageMode", "programmatic")} />
            Programmatic (built-in generative art — free, no model needed)
          </label>
          <label>
            <input type="radio" name="imageMode" checked={form.imageMode === "model"} onChange={() => set("imageMode", "model")} />
            Model (your provider&apos;s image endpoint)
          </label>
        </div>
        <label className="pset-label">Image model</label>
        <input className="pset-input" value={form.imageModel} onChange={(e) => set("imageModel", e.target.value)} placeholder="e.g. google/imagen-4" disabled={form.imageMode !== "model"} />

        <label className="pset-label">Video model (blank = video generation disabled)</label>
        <input className="pset-input" value={form.videoModel} onChange={(e) => set("videoModel", e.target.value)} placeholder="e.g. sora-2" />
      </section>

      <section className="pset-card">
        <h2 className="pset-h2">Voice</h2>
        <label className="pset-label">TTS voice (Kokoro)</label>
        <select className="pset-input" value={form.ttsVoice} onChange={(e) => set("ttsVoice", e.target.value)}>
          {VOICE_OPTIONS.map((v) => (
            <option key={v.value} value={v.value}>
              {v.name} — {v.desc}
            </option>
          ))}
        </select>

        <label className="pset-label">Speech-to-text API key (Groq — enables cloud STT where native speech is blocked)</label>
        <input className="pset-input" type="password" value={form.sttApiKey} onChange={(e) => set("sttApiKey", e.target.value)} placeholder="gsk_…" />
      </section>

      <div className="pset-save">
        <button className="pset-savebtn" onClick={save} disabled={saving}>
          {saving ? "SAVING…" : "SAVE SETTINGS"}
        </button>
        {status && <span className="mono pset-status" role="status">{status}</span>}
      </div>
    </div>
  );
}
