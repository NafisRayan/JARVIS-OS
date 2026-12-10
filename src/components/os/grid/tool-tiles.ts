import { TOOLS, toolImageUrl, type Tool } from "../tools/catalog";
import type { GridCard, GridOptions } from "./infinite-grid";

const TILE = 512;
const SANS = "-apple-system, 'Helvetica Neue', Arial, sans-serif";

/** The self-hosted IBM Plex Mono family (next/font hashes the family name). */
function monoFamily(): string {
  const v = getComputedStyle(document.documentElement).getPropertyValue("--font-plex-mono").trim();
  return v || "'IBM Plex Mono', monospace";
}

function loadImage(src: string, timeoutMs = 8000): Promise<HTMLImageElement> {
  const { promise, resolve, reject } = Promise.withResolvers<HTMLImageElement>();
  const timer = setTimeout(() => reject(new Error("image timeout")), timeoutMs);
  const img = new Image();
  img.crossOrigin = "anonymous"; // Unsplash allows CORS — keeps the canvas untainted
  img.onload = () => {
    clearTimeout(timer);
    resolve(img);
  };
  img.onerror = () => {
    clearTimeout(timer);
    reject(new Error("image failed"));
  };
  img.src = src;
  return promise;
}

function canvas2d(): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = TILE;
  c.height = TILE;
  return [c, c.getContext("2d")!];
}

/** Bakes one tile: photo + category (top-left), title, tag pills, LIVE. */
async function renderToolTile(tool: Tool, mono: string): Promise<string> {
  const [c, x] = canvas2d();
  const img = await loadImage(toolImageUrl(tool)).catch(() => null);
  if (img) {
    const s = Math.max(TILE / img.naturalWidth, TILE / img.naturalHeight);
    const dw = img.naturalWidth * s;
    const dh = img.naturalHeight * s;
    x.drawImage(img, (TILE - dw) / 2, (TILE - dh) / 2, dw, dh);
  } else {
    x.fillStyle = "#131313";
    x.fillRect(0, 0, TILE, TILE);
  }

  // Light scrims so the overlay text reads on any photo.
  const top = x.createLinearGradient(0, 0, 0, TILE * 0.26);
  top.addColorStop(0, "rgba(3,3,3,.4)");
  top.addColorStop(1, "rgba(3,3,3,0)");
  x.fillStyle = top;
  x.fillRect(0, 0, TILE, TILE * 0.26);
  const bottom = x.createLinearGradient(0, TILE * 0.62, 0, TILE);
  bottom.addColorStop(0, "rgba(3,3,3,0)");
  bottom.addColorStop(1, "rgba(3,3,3,.7)");
  x.fillStyle = bottom;
  x.fillRect(0, TILE * 0.62, TILE, TILE * 0.38);

  x.fillStyle = "rgba(255,255,255,.92)";
  x.font = `600 20px ${mono}`;
  x.textBaseline = "top";
  x.fillText(tool.cat, 30, 26);

  // Title: word-wrapped, up to the tile width.
  x.fillStyle = "#ffffff";
  x.font = `600 34px ${SANS}`;
  const lines: string[] = [];
  let line = "";
  for (const w of tool.title.split(" ")) {
    const test = line ? `${line} ${w}` : w;
    if (x.measureText(test).width > TILE - 70 && line) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  const titleY = TILE - 150 - (lines.length - 1) * 38;
  lines.forEach((l, i) => x.fillText(l, 30, titleY + i * 38));

  x.font = `500 15px ${mono}`;
  let tx = 30;
  const ty = TILE - 62;
  for (const tag of tool.tags) {
    const tw = x.measureText(tag).width;
    x.fillStyle = "rgba(24,24,24,.85)";
    x.beginPath();
    x.roundRect(tx, ty, tw + 24, 32, 16);
    x.fill();
    x.fillStyle = "#ffffff";
    x.fillText(tag, tx + 12, ty + 9);
    tx += tw + 36;
  }

  x.fillStyle = "rgba(255,255,255,.75)";
  x.textAlign = "right";
  x.fillText("LIVE", TILE - 30, TILE - 50);

  return c.toDataURL("image/jpeg", 0.92);
}

/** Canvas-only poster used when a tile fails to bake. Never throws. */
function fallbackTile(tool: Tool, mono: string): string {
  const [c, x] = canvas2d();
  const grad = x.createLinearGradient(0, 0, TILE, TILE);
  grad.addColorStop(0, "#0e7490");
  grad.addColorStop(1, "#312e81");
  x.fillStyle = grad;
  x.fillRect(0, 0, TILE, TILE);
  x.fillStyle = "#ffffff";
  x.textAlign = "center";
  x.font = `700 40px ${mono}`;
  x.fillText(tool.title.slice(0, 24), TILE / 2, TILE / 2);
  x.font = `500 15px ${mono}`;
  x.fillText("LIVE — JARVIS", TILE / 2, TILE / 2 + 40);
  return c.toDataURL("image/png");
}

/** All tools → grid cards with baked images. One failing tile never blanks the grid. */
export async function buildToolCards(): Promise<GridCard[]> {
  const mono = monoFamily();
  return Promise.all(
    TOOLS.map(async (t) => {
      let image: string;
      try {
        image = await renderToolTile(t, mono);
      } catch {
        image = fallbackTile(t, mono);
      }
      return { title: t.title, badge: t.cat, image, description: t.seed, tags: t.tags, date: "LIVE" };
    }),
  );
}

/** Viewport-adaptive composition: tall screens get fewer columns, more rows. */
export function gridOptionsFor(width: number, height: number): GridOptions {
  const aspect = width / Math.max(height, 1);
  const portrait = aspect < 1;
  return {
    gridCols: portrait ? 3 : 6,
    gridRows: portrait ? 5 : 4,
    tileSize: 2,
    baseCameraZ: 11 * Math.min(2.1, Math.max(1, 1.78 / aspect)),
    driftSpeed: 0,
    bobX: 0,
    bobY: 0,
    fov: 45,
    postProcessParams: { distortionIntensity: -0.22, vignetteDarkness: 0.15 },
  };
}
