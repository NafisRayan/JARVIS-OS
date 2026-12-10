"use client";

import { useState } from "react";
import { Card, Field, Hint, Pill, Status, TextArea } from "../fields";
import { JSON_HEADERS, errorText, readJson } from "./api";

const MAX_FEEDS = 100;

/** RSS feeds used by the news tool / briefings. Saves only `rssFeeds`. */
export function FeedsSection({ initial }: { initial: string[] }) {
  const [text, setText] = useState(initial.join("\n"));
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState("");

  async function save() {
    const feeds = text
      .split("\n")
      .map((f) => f.trim())
      .filter(Boolean);
    if (feeds.length > MAX_FEEDS) {
      setStatus(`Too many feeds (max ${MAX_FEEDS})`);
      return;
    }
    setSaving(true);
    setStatus("");
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: JSON_HEADERS,
        body: JSON.stringify({ rssFeeds: feeds }),
      });
      const body = await readJson<{ rssFeeds?: string[]; error?: string }>(res);
      if (res.ok) {
        const saved = body?.rssFeeds ?? feeds;
        setText(saved.join("\n"));
        setStatus(`Saved ${saved.length} feed${saved.length === 1 ? "" : "s"}`);
      } else {
        setStatus(errorText(body, `Save failed (${res.status})`));
      }
    } catch {
      setStatus("Save failed — network error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card title="News feeds">
      <Hint>RSS / Atom URLs, one per line. Used for headlines and briefings.</Hint>
      <div className="mt-5">
        <Field label="Feed URLs">
          <TextArea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={6}
            spellCheck={false}
            placeholder="https://feeds.bbci.co.uk/news/world/rss.xml"
            className="font-os-mono break-all"
          />
        </Field>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <Pill variant="primary" onClick={() => void save()} disabled={saving}>
          {saving ? "SAVING…" : "SAVE FEEDS"}
        </Pill>
      </div>
      <Status>{status}</Status>
    </Card>
  );
}
