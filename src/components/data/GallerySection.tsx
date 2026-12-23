"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Download, ImageIcon } from "lucide-react";
import { api } from "@/components/chat/parity/kit";
import { useConfirm } from "@/components/shared/confirm";
import { SectionCard, Status } from "@/components/shared/kit";
import { Option, SelectMenu } from "@/components/shared/select-menu";
import { Button } from "@/components/ui/button";
import { useCloseOnLeave } from "@/hooks/useCloseOnLeave";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { useT } from "@/lib/i18n";
import { STYLE_PRESETS } from "@/lib/image-styles";

type Img = { id: number; prompt: string; mime: string; createdAt: string; url: string };

/** Generated images (5.1): open one to download, restyle or delete it. */
export function GallerySection({ onUseInChat }: { onUseInChat?: (text: string) => void }) {
  const t = useT();
  const confirm = useConfirm();
  const [images, setImages] = useState<Img[]>([]);
  const [page, setPage] = useState(0);
  const [more, setMore] = useState(false);
  const [open, setOpen] = useState<Img | null>(null);
  useCloseOnLeave(open !== null, () => setOpen(null));
  const [style, setStyle] = useState("photo");
  const [status, setStatus] = useState("");
  // The dialog has no Radix trigger, so remember which tile gets focus back.
  const tileRef = useRef<HTMLButtonElement | null>(null);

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
    <SectionCard
      title={t("gallery.title")}
      description="Every image JARVIS generated. Open one to download, restyle or send it back to chat."
    >
      {images.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <ImageIcon aria-hidden />
            </EmptyMedia>
            <EmptyTitle>No images yet</EmptyTitle>
            <EmptyDescription>Ask JARVIS to draw something.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
          {images.map((img) => (
            // The image fills the button, so the stock text height and padding go.
            <Button
              key={img.id}
              variant="outline"
              className="aspect-square h-auto w-full overflow-hidden p-0"
              onClick={(e) => {
                tileRef.current = e.currentTarget;
                setOpen(img);
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={img.url} alt={img.prompt} loading="lazy" className="size-full object-cover" />
            </Button>
          ))}
        </div>
      )}
      {more && (
        <Button
          variant="outline"
          className="self-start"
          onClick={() => {
            const n = page + 1;
            setPage(n);
            void load(n);
          }}
        >
          Load more
        </Button>
      )}
      <Dialog open={open !== null} onOpenChange={(o) => !o && setOpen(null)}>
        {open && (
          <DialogContent
            className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-3xl"
            onCloseAutoFocus={(e) => {
              e.preventDefault();
              tileRef.current?.focus();
            }}
          >
            <DialogHeader>
              <DialogTitle>Image</DialogTitle>
              <DialogDescription className="break-words">{open.prompt}</DialogDescription>
            </DialogHeader>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={open.url} alt={open.prompt} className="mx-auto max-h-[60vh] max-w-full rounded-md" />
            <div className="flex flex-wrap items-center gap-2">
              <SelectMenu value={style} onChange={setStyle} aria-label="Style">
                {Object.keys(STYLE_PRESETS).map((s) => (
                  <Option key={s} value={s}>
                    {s}
                  </Option>
                ))}
              </SelectMenu>
              <Button variant="outline" onClick={() => void restyle(open)}>
                Restyle
              </Button>
              <Button asChild variant="outline">
                <a href={`${open.url}?download=1`}>
                  <Download aria-hidden /> Download
                </a>
              </Button>
              {onUseInChat && (
                <Button
                  onClick={() => {
                    onUseInChat(`![${open.prompt.slice(0, 60)}](${open.url})`);
                    setOpen(null);
                  }}
                >
                  Use in chat
                </Button>
              )}
              <Button variant="destructive" onClick={() => void remove(open)}>
                Delete
              </Button>
            </div>
            <Status>{status}</Status>
          </DialogContent>
        )}
      </Dialog>
    </SectionCard>
  );
}
