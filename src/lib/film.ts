import { desc, eq, inArray } from "drizzle-orm";
import { generateText } from "ai";
import { db } from "@/db";
import { films, generatedVideos } from "@/db/schema";
import { generateAndStoreVideo } from "@/lib/videogen";

/* make_film (OGAM Pro): the LLM writes a 2–6 scene storyboard, each scene
 * goes through the existing provider video pipeline, and the player plays the
 * clips back to back. Scenes are linked to clips by their exact prompt, so
 * clips that finish later (parked + check_video) still join the film. */

export type Scene = { prompt: string; durationSec: number; videoId?: number; error?: string };

export const MIN_SCENES = 2;
export const MAX_SCENES = 6;

export function parseStoryboard(text: string, wanted?: number): Scene[] {
  let raw: unknown;
  const m = text.match(/\[[\s\S]*\]/);
  try {
    raw = JSON.parse(m ? m[0] : text);
  } catch {
    // fallback: one scene per non-empty line
    raw = text
      .split("\n")
      .map((l) => l.replace(/^\s*(?:[-*]|\d+[.)])\s*/, "").trim())
      .filter((l) => l.length > 8)
      .map((prompt) => ({ prompt }));
  }
  const arr = Array.isArray(raw) ? raw : [];
  const scenes = arr
    .map((s) => {
      const o = (typeof s === "string" ? { prompt: s } : s) as { prompt?: unknown; durationSec?: unknown };
      const prompt = typeof o.prompt === "string" ? o.prompt.trim().slice(0, 1000) : "";
      const d = Number(o.durationSec);
      return { prompt, durationSec: d === 8 || d === 12 ? d : 4 };
    })
    .filter((s) => s.prompt);
  const max = Math.min(MAX_SCENES, Math.max(MIN_SCENES, wanted ?? MAX_SCENES));
  return scenes.slice(0, max);
}

export async function writeStoryboard(
  idea: string,
  scenes: number | undefined,
  model: Parameters<typeof generateText>[0]["model"],
): Promise<Scene[]> {
  const n = Math.min(MAX_SCENES, Math.max(MIN_SCENES, scenes ?? 3));
  const { text } = await generateText({
    model,
    system:
      `You are a film director. Write a storyboard of exactly ${n} scenes for a short film. ` +
      'Reply with ONLY a JSON array: [{"prompt": "<vivid visual description incl. camera, lighting, motion>", "durationSec": 4}]. ' +
      "Keep characters and style consistent across scenes.",
    prompt: idea,
    maxOutputTokens: 1500,
  });
  const out = parseStoryboard(text, n);
  if (out.length < MIN_SCENES) throw new Error("Could not write a storyboard. Try a more specific idea.");
  return out;
}

export async function createFilm(title: string, scenes: Scene[]) {
  const [row] = await db.insert(films).values({ title: title.slice(0, 200), scenes, status: "pending" }).returning();
  return row;
}

/** Generate every scene; failures are isolated per scene. */
export async function renderFilm(id: number, gen: typeof generateAndStoreVideo = generateAndStoreVideo) {
  const [film] = await db.select().from(films).where(eq(films.id, id));
  if (!film) return null;
  const scenes = film.scenes as Scene[];
  const results = await Promise.allSettled(scenes.map((s) => gen(s.prompt, String(s.durationSec))));
  const next = scenes.map((s, i) => {
    const r = results[i];
    return r.status === "fulfilled"
      ? { ...s, videoId: r.value.id, error: undefined }
      : { ...s, error: r.reason instanceof Error ? r.reason.message : "failed" };
  });
  const done = next.filter((s) => s.videoId).length;
  const status = done === next.length ? "done" : done > 0 ? "partial" : next.every((s) => s.error && !/still running/i.test(s.error)) ? "failed" : "pending";
  await db.update(films).set({ scenes: next, status }).where(eq(films.id, id));
  return { ...film, scenes: next, status };
}

/** Read a film, linking any clips that finished later by exact prompt. */
export async function getFilm(id: number) {
  const [film] = await db.select().from(films).where(eq(films.id, id));
  if (!film) return null;
  const scenes = film.scenes as Scene[];
  const missing = scenes.filter((s) => !s.videoId).map((s) => s.prompt);
  if (missing.length) {
    const vids = await db
      .select({ id: generatedVideos.id, prompt: generatedVideos.prompt })
      .from(generatedVideos)
      .where(inArray(generatedVideos.prompt, missing))
      .orderBy(desc(generatedVideos.id));
    let changed = false;
    for (const s of scenes) {
      if (s.videoId) continue;
      const v = vids.find((x) => x.prompt === s.prompt);
      if (v) {
        s.videoId = v.id;
        s.error = undefined;
        changed = true;
      }
    }
    if (changed) {
      const status = scenes.every((s) => s.videoId) ? "done" : "partial";
      await db.update(films).set({ scenes, status }).where(eq(films.id, id));
      film.status = status;
    }
  }
  return { ...film, scenes, clips: scenes.filter((s) => s.videoId).map((s) => `/api/videos/${s.videoId}`) };
}
