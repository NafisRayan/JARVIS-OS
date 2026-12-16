/* Image studio helpers: style presets, intent detection, safety filter. */

export const STYLE_PRESETS: Record<string, string> = {
  photo: "photorealistic, natural lighting, sharp focus, high detail",
  cinematic: "cinematic still, dramatic lighting, shallow depth of field, film grain, wide aspect",
  anime: "anime style, clean line art, vibrant cel shading",
  watercolor: "watercolor painting, soft washes, textured paper",
  pixel: "pixel art, 16-bit, limited palette, crisp pixels",
  "line-art": "minimal black ink line art, white background",
  "3d-render": "3D render, octane, soft global illumination, studio backdrop",
  sketch: "pencil sketch, graphite shading, hand-drawn",
};

export function applyStyle(prompt: string, style?: string): string {
  const s = style ? STYLE_PRESETS[style] : undefined;
  return s ? `${prompt.trim()}, ${s}` : prompt.trim();
}

const INTENT_RE =
  /\b(draw|paint|sketch|illustrate|render)\b|\b(generate|create|make|design)\b[^.?!]{0,40}\b(image|picture|photo|illustration|drawing|logo|wallpaper|art(?:work)?)\b|\b(image|picture|photo) of\b/i;

export function detectImageIntent(text: string): boolean {
  return INTENT_RE.test(text);
}

const BLOCKLIST = [
  "child porn",
  "cp ",
  "underage",
  "minor nude",
  "nude child",
  "loli",
  "shota",
  "bestiality",
  "rape",
  "gore",
  "beheading",
  "dismember",
];

export function checkImagePrompt(prompt: string): { ok: true } | { ok: false; reason: string } {
  const p = ` ${prompt.toLowerCase()} `;
  const hit = BLOCKLIST.find((w) => p.includes(w));
  return hit ? { ok: false, reason: "That image request is blocked by the content safety filter." } : { ok: true };
}
