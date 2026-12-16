/* Share card: render a Q&A to a canvas PNG (OGAM ShareCard). Layout math is
 * pure (wrapLines) so it is unit-testable; drawing runs client-side. */

export const CARD_WIDTH = 1200;
export const CARD_MAX_HEIGHT = 1500;

export function wrapLines(
  text: string,
  maxWidth: number,
  measure: (s: string) => number,
  maxLines: number,
): string[] {
  const out: string[] = [];
  for (const para of text.replace(/\r/g, "").split("\n")) {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) {
      out.push("");
      continue;
    }
    let line = "";
    for (const w of words) {
      const next = line ? `${line} ${w}` : w;
      if (measure(next) <= maxWidth || !line) line = next;
      else {
        out.push(line);
        line = w;
      }
    }
    out.push(line);
  }
  if (out.length > maxLines) {
    const cut = out.slice(0, maxLines);
    cut[maxLines - 1] = `${cut[maxLines - 1].replace(/\s+\S*$/, "")}…`;
    return cut;
  }
  return out;
}

export async function renderShareCard(question: string, answer: string): Promise<Blob> {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unsupported");
  const pad = 72;
  const inner = CARD_WIDTH - pad * 2;
  ctx.font = "600 34px system-ui, sans-serif";
  const qLines = wrapLines(question, inner, (s) => ctx.measureText(s).width, 4);
  ctx.font = "400 30px system-ui, sans-serif";
  const aLines = wrapLines(answer, inner, (s) => ctx.measureText(s).width, 30);
  const height = Math.min(CARD_MAX_HEIGHT, pad * 2 + 70 + qLines.length * 46 + 40 + aLines.length * 42 + 60);
  canvas.width = CARD_WIDTH;
  canvas.height = height;
  ctx.fillStyle = "#0f0f0f";
  ctx.fillRect(0, 0, CARD_WIDTH, height);
  ctx.strokeStyle = "rgba(255,255,255,0.12)";
  ctx.strokeRect(24, 24, CARD_WIDTH - 48, height - 48);
  let y = pad + 20;
  ctx.fillStyle = "#9be7ff";
  ctx.font = "700 26px system-ui, sans-serif";
  ctx.fillText("J.A.R.V.I.S.", pad, y);
  y += 60;
  ctx.fillStyle = "#ffffff";
  ctx.font = "600 34px system-ui, sans-serif";
  for (const l of qLines) {
    ctx.fillText(l, pad, y);
    y += 46;
  }
  y += 30;
  ctx.fillStyle = "rgba(255,255,255,0.82)";
  ctx.font = "400 30px system-ui, sans-serif";
  for (const l of aLines) {
    if (y > height - pad) break;
    ctx.fillText(l, pad, y);
    y += 42;
  }
  return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("toBlob failed"))), "image/png"));
}

export async function shareOrDownload(blob: Blob, filename: string) {
  const file = new File([blob], filename, { type: blob.type });
  const nav = navigator as Navigator & { canShare?: (d: unknown) => boolean };
  if (nav.share && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file] });
      return;
    } catch {
      /* user cancelled or unsupported — fall back to download */
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
