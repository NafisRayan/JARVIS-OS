import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { generatedImages } from "@/db/schema";
import { readBodyBytes, safeFetch } from "@/lib/safe-fetch";
import { getSettings } from "@/lib/settings";
import { getActiveProvider } from "@/lib/providers";

export type GeneratedImage = {
  id: number;
  prompt: string;
  mode: "programmatic" | "model";
  mime: string;
  url: string;
};

/* ---------- programmatic generator (no models, deterministic) ---------- */

/** xorshift PRNG seeded from a string hash — same prompt, same artwork. */
function seededRandom(seedStr: string) {
  let h = 1779033703 ^ seedStr.length;
  for (let i = 0; i < seedStr.length; i++) {
    h = Math.imul(h ^ seedStr.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let s = h >>> 0;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

/**
 * Procedurally draw an SVG "generative art" piece from the prompt:
 * gradient backdrop derived from prompt words + flow-field polylines + orbs.
 * Zero external services, fully deterministic per prompt.
 */
export function generateProgrammaticSvg(prompt: string, size = 512): string {
  const rand = seededRandom(prompt.toLowerCase().trim() || "jarvis");
  const hue = Math.floor(rand() * 360);
  const hue2 = (hue + 40 + Math.floor(rand() * 80)) % 360;
  const palette = Array.from({ length: 5 }, (_, i) =>
    `hsl(${(hue + i * 25) % 360} ${55 + Math.floor(rand() * 35)}% ${45 + Math.floor(rand() * 30)}%)`,
  );

  // Flow-field polylines
  const lines: string[] = [];
  const lineCount = 24 + Math.floor(rand() * 26);
  for (let l = 0; l < lineCount; l++) {
    let x = rand() * size;
    let y = rand() * size;
    let angle = rand() * Math.PI * 2;
    const pts = [`M ${x.toFixed(1)} ${y.toFixed(1)}`];
    const steps = 30 + Math.floor(rand() * 40);
    for (let s = 0; s < steps; s++) {
      angle += (rand() - 0.5) * 0.9;
      x += Math.cos(angle) * 9;
      y += Math.sin(angle) * 9;
      pts.push(`L ${x.toFixed(1)} ${y.toFixed(1)}`);
    }
    lines.push(
      `<path d="${pts.join(" ")}" fill="none" stroke="${palette[Math.floor(rand() * palette.length)]}" stroke-width="${(0.6 + rand() * 2.2).toFixed(2)}" stroke-opacity="${(0.25 + rand() * 0.55).toFixed(2)}" stroke-linecap="round"/>`,
    );
  }

  // Orbs
  const orbs: string[] = [];
  const orbCount = 3 + Math.floor(rand() * 5);
  for (let o = 0; o < orbCount; o++) {
    orbs.push(
      `<circle cx="${(rand() * size).toFixed(1)}" cy="${(rand() * size).toFixed(1)}" r="${(10 + rand() * 60).toFixed(1)}" fill="${palette[Math.floor(rand() * palette.length)]}" opacity="${(0.18 + rand() * 0.35).toFixed(2)}" filter="url(#blur)"/>`,
    );
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
<defs>
<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
<stop offset="0%" stop-color="hsl(${hue} 45% 16%)"/>
<stop offset="100%" stop-color="hsl(${hue2} 55% 9%)"/>
</linearGradient>
<filter id="blur"><feGaussianBlur stdDeviation="${(12 + rand() * 26).toFixed(1)}"/></filter>
</defs>
<rect width="${size}" height="${size}" fill="url(#bg)"/>
${orbs.join("\n")}
${lines.join("\n")}
<text x="50%" y="${size - 14}" text-anchor="middle" font-family="monospace" font-size="11" fill="hsl(${hue} 30% 78%)" opacity="0.85">${prompt.slice(0, 60).replace(/[<>&]/g, "")}</text>
</svg>`;
}

/* ---------- model-mode generator (OpenAI-compatible images endpoint) ---------- */

async function generateViaModel(prompt: string, size: string): Promise<{ mime: string; data: string }> {
  const provider = await getActiveProvider();
  if (!provider.imageModel || !provider.baseUrl || (!provider.apiKey && provider.kind !== "ollama")) {
    throw new Error(
      "Image model is not configured. Set an image model in Settings (and pick 'model' as the generation mode).",
    );
  }
  // SSRF guards: baseUrl is user-configured; first.url is provider-response-
  // controlled (a malicious/compromised provider must not turn the server into
  // an internal fetcher). Both re-checked on every redirect hop.
  const res = await safeFetch(`${provider.baseUrl}/images/generations`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(provider.apiKey ? { authorization: `Bearer ${provider.apiKey}` } : {}),
    },
    body: JSON.stringify({ model: provider.imageModel, prompt, n: 1, size }),
  });
  if (!res.ok) {
    const detail = (await res.text()).slice(0, 200);
    throw new Error(`Image generation failed (${res.status}): ${detail}`);
  }
  const json = (await res.json()) as {
    data?: Array<{ b64_json?: string; url?: string }>;
  };
  const first = json.data?.[0];
  if (first?.b64_json) return { mime: "image/png", data: first.b64_json };
  if (first?.url) {
    // Provider-returned image over an untrusted URL: generous timeout (media,
    // not JSON) — the 15s default covers body reads too.
    const img = await safeFetch(first.url, { timeoutMs: 120_000 });
    if (!img.ok) throw new Error(`Failed to download generated image (${img.status})`);
    const buf = await readBodyBytes(img, 25_000_000);
    return { mime: img.headers.get("content-type") ?? "image/png", data: buf.toString("base64") };
  }
  throw new Error("Image endpoint returned no image data.");
}

/* ---------- public API ---------- */

/** Generate per the configured mode, store, and return a chat-renderable result. */
export async function generateAndStoreImage(
  prompt: string,
  size = "512x512",
): Promise<GeneratedImage> {
  const settings = await getSettings();
  let mime: string;
  let data: string;
  if (settings.imageMode === "model") {
    const img = await generateViaModel(prompt, size);
    mime = img.mime;
    data = img.data;
  } else {
    const px = Number.parseInt(size, 10) || 512;
    mime = "image/svg+xml";
    data = generateProgrammaticSvg(prompt, Math.min(Math.max(px, 128), 1024));
  }
  const [row] = await db
    .insert(generatedImages)
    .values({ prompt, mode: settings.imageMode, mime, data })
    .returning({ id: generatedImages.id, createdAt: generatedImages.createdAt });
  return {
    id: row.id,
    prompt,
    mode: settings.imageMode as "programmatic" | "model",
    mime,
    url: `/api/images/${row.id}`,
  };
}

export async function getImage(id: number): Promise<{ mime: string; data: string } | null> {
  const rows = await db.select().from(generatedImages).where(eq(generatedImages.id, id));
  return rows[0] ? { mime: rows[0].mime, data: rows[0].data } : null;
}

export async function listImages(limit = 30, offset = 0): Promise<
  Array<{ id: number; prompt: string; mode: string; url: string; createdAt: string }>
> {
  const rows = await db
    .select({
      id: generatedImages.id,
      prompt: generatedImages.prompt,
      mode: generatedImages.mode,
      createdAt: generatedImages.createdAt,
    })
    .from(generatedImages)
    .orderBy(desc(generatedImages.id))
    .limit(limit)
    .offset(offset);
  return rows.map((r) => ({
    ...r,
    url: `/api/images/${r.id}`,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function deleteImage(id: number): Promise<boolean> {
  const deleted = await db.delete(generatedImages).where(eq(generatedImages.id, id)).returning();
  return deleted.length > 0;
}


