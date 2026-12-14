import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { generatedVideos, videoJobs } from "@/db/schema";
import { readBodyBytes, safeFetch } from "@/lib/safe-fetch";
import { getActiveProvider } from "@/lib/providers";

export type GeneratedVideo = {
  id: number;
  prompt: string;
  model: string;
  seconds: string;
  mime: string;
  url: string;
};

/* ---------- model generator (OpenAI-compatible videos endpoint) ---------- *
 * Mirrors OpenAI's Sora video API shape, which OpenAI-compatible providers
 * copy: create a job, poll it, then download the finished bytes.
 *   POST {baseUrl}/videos            { model, prompt, seconds?, size? } -> { id, status }
 *   GET  {baseUrl}/videos/{id}       -> { id, status, progress, error }
 *   GET  {baseUrl}/videos/{id}/content -> video bytes
 */

const POLL_INTERVAL_MS = 5_000;
/** Tool wait cap before the job is parked as pending (check_video resumes it).
 * Env override exists for tests. */
const JOB_TIMEOUT_MS = Number(process.env.VIDEO_JOB_TIMEOUT_MS) || 300_000;
const SIZE_PATTERN = /^\d{2,5}x\d{2,5}$/;

type VideoJob = {
  id?: string;
  status?: string; // queued | in_progress | completed | failed
  progress?: number;
  error?: { code?: string; message?: string } | string | null;
};

function jobErrorMessage(job: VideoJob): string {
  const err = job.error;
  if (!err) return "unknown error";
  if (typeof err === "string") return err;
  return err.message || err.code || "unknown error";
}

async function requireVideoConfig(): Promise<{ baseUrl: string; apiKey: string; model: string }> {
  const provider = await getActiveProvider();
  if (!provider.videoModel || !provider.baseUrl || (!provider.apiKey && provider.kind !== "ollama")) {
    throw new Error(
      "Video generation is not configured. Set a video model in Settings (e.g. sora-2) — it must exist on your provider and the provider must expose the OpenAI-compatible /videos endpoint.",
    );
  }
  return { baseUrl: provider.baseUrl, apiKey: provider.apiKey, model: provider.videoModel };
}

function authHeaders(apiKey: string): HeadersInit {
  return apiKey ? { authorization: `Bearer ${apiKey}` } : {};
}

async function createJob(
  cfg: { baseUrl: string; apiKey: string; model: string },
  input: { prompt: string; seconds: string; size?: string },
): Promise<VideoJob> {
  // SSRF guard: baseUrl is user-configured; re-checked on every redirect hop.
  const res = await safeFetch(`${cfg.baseUrl}/videos`, {
    method: "POST",
    headers: { "content-type": "application/json", ...authHeaders(cfg.apiKey) },
    body: JSON.stringify({
      model: cfg.model,
      prompt: input.prompt,
      seconds: input.seconds,
      ...(input.size ? { size: input.size } : {}),
    }),
  });
  if (!res.ok) {
    const detail = (await res.text()).slice(0, 200);
    throw new Error(`Video job creation failed (${res.status}): ${detail}`);
  }
  return (await res.json()) as VideoJob;
}

/** Poll failure with retryability: 4xx means the provider has no such job
 * (expired/unknown — nothing to resume); 5xx/timeout/network may be transient
 * and must NOT abandon a paid-for job. */
class JobPollError extends Error {
  retryable: boolean;
  constructor(message: string, retryable: boolean) {
    super(message);
    this.retryable = retryable;
  }
}

async function fetchJob(cfg: { baseUrl: string; apiKey: string }, jobId: string): Promise<VideoJob> {
  let res: Response;
  try {
    res = await safeFetch(`${cfg.baseUrl}/videos/${jobId}`, { headers: authHeaders(cfg.apiKey) });
  } catch (err) {
    throw new JobPollError(err instanceof Error ? err.message : "job poll failed", true);
  }
  if (!res.ok) {
    const detail = (await res.text()).slice(0, 200);
    throw new JobPollError(`Video job poll failed (${res.status}): ${detail}`, res.status >= 500);
  }
  return (await res.json()) as VideoJob;
}

async function downloadContent(
  cfg: { baseUrl: string; apiKey: string },
  jobId: string,
): Promise<{ mime: string; bytes: Buffer }> {
  // Provider-returned clip over an untrusted URL; 100MB covers any sane short
  // generation without an unbounded buffer. Real timeout — the default 15s
  // would abort mid-download on a ~45MB clip at 25Mbps, after the paid
  // generation already completed.
  const res = await safeFetch(`${cfg.baseUrl}/videos/${jobId}/content`, {
    headers: authHeaders(cfg.apiKey),
    timeoutMs: 300_000,
  });
  if (!res.ok) {
    throw new Error(`Video download failed (${res.status})`);
  }
  const buf = await readBodyBytes(res, 100_000_000);
  // The provider controls this header; only real video types are stored so a
  // compromised provider can't smuggle executable content into /api/videos.
  const rawMime = res.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  const mime = rawMime === "video/webm" ? "video/webm" : "video/mp4";
  // Raw bytes end to end: no base64 in storage, no decode amplification on serve.
  return { mime, bytes: buf };
}

/* ---------- public API ---------- */

/** Job ids mid-resume: two concurrent check_video calls (model tool call plus
 * a second tab) must not both download and both insert the same clip. */
const checkJobsInFlight = new Set<string>();

/** Create + poll a video job, download the result, store it, return a chat-renderable URL.
 * If the job outlives the wait cap it is parked in video_jobs — checkPendingVideos
 * finishes it later, so the clip is never lost. */
export async function generateAndStoreVideo(
  prompt: string,
  seconds = "4",
  size?: string,
): Promise<GeneratedVideo> {
  if (size && !SIZE_PATTERN.test(size)) {
    throw new Error(`Invalid size "${size}" — use WIDTHxHEIGHT (e.g. "1280x720").`);
  }
  const cfg = await requireVideoConfig();
  const created = await createJob(cfg, { prompt, seconds, size });
  const jobId = created.id;
  if (!jobId) throw new Error("Video endpoint returned no job id.");

  const deadline = Date.now() + JOB_TIMEOUT_MS;
  let job = created;
  let pollFailures = 0;
  while (job.status !== "completed" && job.status !== "failed") {
    if (Date.now() > deadline) {
      await parkPendingJob(jobId, prompt, cfg.model, seconds, size ?? "");
      throw new Error(
        `Video generation is still running on the provider (job ${jobId}). It is saved as pending — call check_video in a minute or two to pick up the finished clip.`,
      );
    }
    const { promise, resolve } = Promise.withResolvers<void>();
    setTimeout(resolve, POLL_INTERVAL_MS);
    await promise;
    try {
      job = await fetchJob(cfg, jobId);
      pollFailures = 0;
    } catch (err) {
      // A transient poll failure must not abandon an already-paid-for job
      // (only the deadline path parks it); a retryable error that persists
      // across several polls, or any non-retryable one, still surfaces.
      if (err instanceof JobPollError && err.retryable && ++pollFailures < 5) continue;
      throw err;
    }
  }
  if (job.status === "failed") {
    throw new Error(`Video generation failed: ${jobErrorMessage(job)}`);
  }

  const { mime, bytes } = await downloadContent(cfg, jobId);
  const [row] = await db
    .insert(generatedVideos)
    .values({ prompt, model: cfg.model, seconds, mime, bytes, data: "" })
    .returning({ id: generatedVideos.id, createdAt: generatedVideos.createdAt });
  return { id: row.id, prompt, model: cfg.model, seconds, mime, url: `/api/videos/${row.id}` };
}

async function parkPendingJob(
  jobId: string,
  prompt: string,
  model: string,
  seconds: string,
  size: string,
): Promise<void> {
  await db.delete(videoJobs).where(eq(videoJobs.jobId, jobId));
  await db.insert(videoJobs).values({ jobId, prompt, model, seconds, size });
}

/** Resume parked video jobs: finish completed ones (returns chat-renderable
 * links), drop failed ones, leave still-running ones parked. */
export async function checkPendingVideos(): Promise<{
  completed: Array<{ prompt: string; videoUrl: string }>;
  failed: Array<{ prompt: string; error: string }>;
  stillRunning: number;
}> {
  const cfg = await requireVideoConfig();
  const rows = await db.select().from(videoJobs).orderBy(desc(videoJobs.id)).limit(5);
  const completed: Array<{ prompt: string; videoUrl: string }> = [];
  const failed: Array<{ prompt: string; error: string }> = [];
  let stillRunning = 0;
  for (const row of rows) {
    if (checkJobsInFlight.has(row.jobId)) {
      stillRunning++;
      continue;
    }
    checkJobsInFlight.add(row.jobId);
    try {
      let job: VideoJob;
      try {
        job = await fetchJob(cfg, row.jobId);
      } catch (err) {
        if (err instanceof JobPollError && err.retryable) {
          // Transient poll failure (timeout/5xx/rate limit) — keep the parked job
          // so a later check can still collect the already-paid-for clip.
          stillRunning++;
          continue;
        }
        // Provider lost the job (expired/unknown, 4xx) — nothing to resume.
        failed.push({
          prompt: row.prompt,
          error: err instanceof Error ? err.message : "job poll failed",
        });
        await db.delete(videoJobs).where(eq(videoJobs.id, row.id));
        continue;
      }
      if (job.status === "completed") {
        let content: { mime: string; bytes: Buffer };
        try {
          content = await downloadContent(cfg, row.jobId);
        } catch {
          // Download failed but the job exists — keep it parked for the next check.
          stillRunning++;
          continue;
        }
        const { mime, bytes } = content;
        const [inserted] = await db
          .insert(generatedVideos)
          .values({ prompt: row.prompt, model: row.model, seconds: row.seconds, mime, bytes, data: "" })
          .returning({ id: generatedVideos.id });
        completed.push({ prompt: row.prompt, videoUrl: `/api/videos/${inserted.id}` });
        await db.delete(videoJobs).where(eq(videoJobs.id, row.id));
      } else if (job.status === "failed") {
        failed.push({ prompt: row.prompt, error: jobErrorMessage(job) });
        await db.delete(videoJobs).where(eq(videoJobs.id, row.id));
      } else {
        stillRunning++;
      }
    } finally {
      checkJobsInFlight.delete(row.jobId);
    }
  }
  return { completed, failed, stillRunning };
}

export async function getVideo(id: number): Promise<{ mime: string; data: Buffer } | null> {
  const rows = await db.select().from(generatedVideos).where(eq(generatedVideos.id, id));
  const row = rows[0];
  if (!row) return null;
  // New rows store raw bytes in `bytes`; legacy rows (pre-bytea) keep base64
  // text in `data`. One Buffer either way.
  const bytes = row.bytes ?? Buffer.from(row.data ?? "", "base64");
  return { mime: row.mime, data: bytes };
}

export async function listVideos(limit = 30): Promise<
  Array<{ id: number; prompt: string; model: string; seconds: string; url: string; createdAt: string }>
> {
  const rows = await db
    .select({
      id: generatedVideos.id,
      prompt: generatedVideos.prompt,
      model: generatedVideos.model,
      seconds: generatedVideos.seconds,
      createdAt: generatedVideos.createdAt,
    })
    .from(generatedVideos)
    .orderBy(desc(generatedVideos.id))
    .limit(limit);
  return rows.map((r) => ({
    ...r,
    url: `/api/videos/${r.id}`,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function deleteVideo(id: number): Promise<boolean> {
  const deleted = await db.delete(generatedVideos).where(eq(generatedVideos.id, id)).returning();
  return deleted.length > 0;
}
