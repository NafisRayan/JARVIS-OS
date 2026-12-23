"use client";

import { useCallback, useEffect, useState } from "react";
import { api, rowCls, type Kit } from "./kit";
import { STYLE_PRESETS } from "@/lib/image-styles";
import { WRITING_MODES } from "@/lib/writing-modes";
import { useT } from "@/lib/i18n";
import { useConfirm } from "./ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/* ---------------- 5.1 Gallery (+ films) ---------------- */
type Img = { id: number; prompt: string; mime: string; createdAt: string; url: string };

export function GallerySection({ kit, onUseInChat }: { kit: Kit; onUseInChat?: (text: string) => void }) {
  const { Card, Hint, Pill, Select, Status } = kit;
  const t = useT();
  const confirm = useConfirm();
  const [images, setImages] = useState<Img[]>([]);
  const [page, setPage] = useState(0);
  const [more, setMore] = useState(false);
  const [open, setOpen] = useState<Img | null>(null);
  const [style, setStyle] = useState("photo");
  const [status, setStatus] = useState("");

  const load = useCallback(async (p: number) => {
    const r = await api<{ images: Img[]; hasMore: boolean }>(`/api/images?page=${p}`).catch(() => ({ images: [], hasMore: false }));
    setImages((prev) => (p === 0 ? r.images : [...prev, ...r.images]));
    setMore(r.hasMore);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- mount-time fetch / external sync
    void load(0);
  }, [load]);

  async function remove(img: Img) {
    if (!(await confirm({ title: "Delete image?", body: "This image will be removed from your gallery.", confirmLabel: "Delete", danger: true }))) return;
    await api(`/api/images?id=${img.id}`, { method: "DELETE" }).catch(() => {});
    setOpen(null);
    setImages((prev) => prev.filter((i) => i.id !== img.id));
  }

  async function restyle(img: Img) {
    setStatus("Restyling…");
    try {
      const r = await api<{ image: Img }>("/api/images", { method: "POST", json: { prompt: img.prompt, style } });
      setImages((prev) => [r.image, ...prev]);
      setOpen(r.image);
      setStatus("Done.");
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Restyle failed");
    }
  }

  return (
    <Card title={t("gallery.title")}>
      <Hint>Every image JARVIS generated. Open one to download, restyle or send it back to chat.</Hint>
      <div className="mt-5 grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
        {images.map((img) => (
          <Button variant="bare" size="none" key={img.id} type="button" onClick={() => setOpen(img)} className="aspect-square overflow-hidden rounded-lg border border-white/10">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={img.url} alt={img.prompt} loading="lazy" className="size-full object-cover" />
          </Button>
        ))}
      </div>
      {images.length === 0 && <p className="mt-4 text-sm opacity-60">No images yet — ask JARVIS to draw something.</p>}
      {more && (
        <div className="mt-4">
          <Pill
            onClick={() => {
              const n = page + 1;
              setPage(n);
              void load(n);
            }}
          >
            Load more
          </Pill>
        </div>
      )}
      {open && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4" onClick={() => setOpen(null)}>
          <div className="max-h-full w-full max-w-3xl overflow-auto rounded-2xl bg-neutral-900 p-4 text-white" onClick={(e) => e.stopPropagation()}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={open.url} alt={open.prompt} className="mx-auto max-h-[60vh] rounded-lg" />
            <p className="mt-3 text-sm opacity-80">{open.prompt}</p>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <a href={`${open.url}?download=1`} className="rounded-full border border-white/30 px-4 py-2 text-sm">
                Download
              </a>
              <Select value={style} onChange={(e) => setStyle(e.target.value)} className="!w-auto">
                {Object.keys(STYLE_PRESETS).map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </Select>
              <Pill onClick={() => void restyle(open)}>Restyle</Pill>
              {onUseInChat && (
                <Pill
                  onClick={() => {
                    onUseInChat(`![${open.prompt.slice(0, 60)}](${open.url})`);
                    setOpen(null);
                  }}
                >
                  Use in chat
                </Pill>
              )}
              <Pill onClick={() => void remove(open)}>Delete</Pill>
              <Pill onClick={() => setOpen(null)}>Close</Pill>
            </div>
            <Status>{status}</Status>
          </div>
        </div>
      )}
    </Card>
  );
}

/* ---------------- 7.2 Device inbox ---------------- */
type Item = { id: number; kind: "text" | "url" | "image" | "file"; content: string; name: string; createdAt: string; consumedAt: string | null };

export function InboxSection({ kit }: { kit: Kit }) {
  const { Card, Hint, Pill, List, Status } = kit;
  const t = useT();
  const [items, setItems] = useState<Item[]>([]);
  const [status, setStatus] = useState("");
  const load = useCallback(async () => {
    setItems((await api<{ items: Item[] }>("/api/inbox").catch(() => ({ items: [] }))).items);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- mount-time fetch / external sync
    void load();
    const onFocus = () => void load();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [load]);

  async function sendClipboard() {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) return setStatus("Clipboard is empty.");
      await api("/api/inbox", { method: "POST", json: { text } });
      setStatus("Sent to your other devices.");
      await load();
    } catch {
      setStatus("Clipboard access was blocked — paste into the box instead.");
    }
  }

  async function sendFile(file: File) {
    const form = new FormData();
    form.append("file", file);
    const res = await fetch("/api/inbox", { method: "POST", body: form });
    setStatus(res.ok ? `Sent ${file.name}` : "Send failed");
    await load();
  }

  async function copy(it: Item) {
    await navigator.clipboard.writeText(it.content).catch(() => {});
    setStatus("Copied.");
  }

  return (
    <Card title={t("inbox.title")}>
      <Hint>Send clipboard text, links or files between your paired devices. Items disappear after 24 hours.</Hint>
      <div className="mt-4 flex flex-wrap gap-2">
        <Pill variant="primary" onClick={() => void sendClipboard()}>
          {t("inbox.send")}
        </Pill>
        <Label className="inline-flex gap-0 font-normal leading-5 select-text cursor-pointer items-center rounded-full border border-white/20 px-4 py-2 text-sm">
          Send file
          <Input variant="bare" type="file" className="hidden" onChange={(e) => e.target.files?.[0] && void sendFile(e.target.files[0])} />
        </Label>
      </div>
      <List>
        {items.length === 0 && <li className="px-4 py-3 text-sm opacity-60">Inbox empty.</li>}
        {items.map((it) => (
          <li key={it.id} className={rowCls}>
            <span className="min-w-0">
              <span className="block truncate">{it.kind === "image" || it.kind === "file" ? `📎 ${it.name}` : it.content}</span>
              <span className="block text-xs opacity-60">{new Date(it.createdAt).toLocaleString()}</span>
            </span>
            <span className="flex shrink-0 gap-2">
              {it.kind === "url" && (
                <a href={it.content} target="_blank" rel="noreferrer noopener" className="rounded-full border border-white/20 px-3 py-1.5 text-xs">
                  Open
                </a>
              )}
              {(it.kind === "text" || it.kind === "url") && <Pill onClick={() => void copy(it)}>Copy</Pill>}
              {(it.kind === "image" || it.kind === "file") && (
                <a href={`/api/inbox/${it.id}`} className="rounded-full border border-white/20 px-3 py-1.5 text-xs">
                  Download
                </a>
              )}
              <Pill onClick={() => void api(`/api/inbox/${it.id}`, { method: "DELETE" }).then(load)}>Delete</Pill>
            </span>
          </li>
        ))}
      </List>
      <Status>{status}</Status>
    </Card>
  );
}

/* ---------------- 6.1 Writing scratchpad ---------------- */
export function WriteSection({ kit, initial = "" }: { kit: Kit; initial?: string }) {
  const { Card, TextArea, Select, Pill, Status, Hint } = kit;
  const t = useT();
  const [text, setText] = useState(initial);
  const [mode, setMode] = useState<string>("improve");
  const [lang, setLang] = useState("Bangla");
  const [out, setOut] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  // eslint-disable-next-line react-hooks/set-state-in-effect -- mount-time fetch / external sync
  useEffect(() => setText(initial), [initial]);

  async function run() {
    setBusy(true);
    setStatus("");
    try {
      const r = await api<{ result: string }>("/api/writing", { method: "POST", json: { text, mode: mode === "translate" ? `translate:${lang}` : mode } });
      setOut(r.result);
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card title={t("write.title")}>
      <Hint>Improve, fix, shorten, lengthen, change tone, bullet or translate any text. Share text to JARVIS from other apps to land here.</Hint>
      <TextArea rows={7} className="mt-4" placeholder={t("write.placeholder")} value={text} onChange={(e) => setText(e.target.value)} />
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Select value={mode} onChange={(e) => setMode(e.target.value)} className="!w-auto">
          {WRITING_MODES.map((m) => (
            <option key={m} value={m}>
              {m.replace("_", " ")}
            </option>
          ))}
          <option value="translate">translate</option>
        </Select>
        {mode === "translate" && <Input variant="bare" value={lang} onChange={(e) => setLang(e.target.value)} className="rounded-lg border border-white/20 bg-transparent px-3 py-2 text-sm" aria-label="Target language" />}
        <Pill variant="primary" disabled={busy || !text.trim()} onClick={() => void run()}>
          {busy ? "…" : t("action.improve")}
        </Pill>
      </div>
      {out && (
        <div className="mt-5 rounded-xl border border-white/15 p-4">
          <DiffView before={text} after={out} />
          <div className="mt-3 flex gap-2">
            <Pill onClick={() => void navigator.clipboard.writeText(out).then(() => setStatus("Copied."))}>{t("action.copy")}</Pill>
            <Pill onClick={() => setText(out)}>Use as input</Pill>
          </div>
        </div>
      )}
      <Status>{status}</Status>
    </Card>
  );
}

/** Word-level diff: removed words struck through, added words highlighted. */
export function diffWords(a: string, b: string): Array<{ t: "same" | "add" | "del"; w: string }> {
  const A = a.split(/(\s+)/);
  const B = b.split(/(\s+)/);
  if (A.length * B.length > 4_000_000) return [{ t: "add", w: b }];
  const dp: number[][] = Array.from({ length: A.length + 1 }, () => new Array<number>(B.length + 1).fill(0));
  for (let i = A.length - 1; i >= 0; i--)
    for (let j = B.length - 1; j >= 0; j--) dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out: Array<{ t: "same" | "add" | "del"; w: string }> = [];
  let i = 0;
  let j = 0;
  while (i < A.length && j < B.length) {
    if (A[i] === B[j]) {
      out.push({ t: "same", w: A[i++] });
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) out.push({ t: "del", w: A[i++] });
    else out.push({ t: "add", w: B[j++] });
  }
  while (i < A.length) out.push({ t: "del", w: A[i++] });
  while (j < B.length) out.push({ t: "add", w: B[j++] });
  return out;
}

function DiffView({ before, after }: { before: string; after: string }) {
  return (
    <p className="text-sm leading-relaxed whitespace-pre-wrap">
      {diffWords(before, after).map((p, k) =>
        p.t === "same" ? (
          <span key={k}>{p.w}</span>
        ) : p.t === "add" ? (
          <mark key={k} className="rounded bg-emerald-500/25 text-inherit">
            {p.w}
          </mark>
        ) : (
          <del key={k} className="opacity-50">
            {p.w}
          </del>
        ),
      )}
    </p>
  );
}
