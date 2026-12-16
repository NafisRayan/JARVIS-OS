import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { desc, eq, sql } from "drizzle-orm";

process.env.DATABASE_URL = "pglite:";

const DDL = [
  `CREATE TABLE video_jobs (id SERIAL PRIMARY KEY, job_id TEXT NOT NULL, prompt TEXT NOT NULL, model TEXT NOT NULL DEFAULT '', seconds TEXT NOT NULL DEFAULT '', size TEXT NOT NULL DEFAULT '', created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  `CREATE TABLE generated_videos (id SERIAL PRIMARY KEY, prompt TEXT NOT NULL, model TEXT NOT NULL DEFAULT '', seconds TEXT NOT NULL DEFAULT '', mime TEXT NOT NULL DEFAULT 'video/mp4', data TEXT NOT NULL DEFAULT '', bytes BYTEA, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  `CREATE TABLE settings (id INTEGER PRIMARY KEY DEFAULT 1, base_url TEXT NOT NULL DEFAULT '', api_key TEXT NOT NULL DEFAULT '', model TEXT NOT NULL DEFAULT '', vision_capable BOOLEAN NOT NULL DEFAULT FALSE, tool_capable BOOLEAN NOT NULL DEFAULT TRUE, tts_voice TEXT NOT NULL DEFAULT '', stt_api_key TEXT NOT NULL DEFAULT '', code_execution BOOLEAN NOT NULL DEFAULT FALSE, rss_feeds TEXT NOT NULL DEFAULT '[]', location TEXT NOT NULL DEFAULT '', embeddings_model TEXT NOT NULL DEFAULT '', image_mode TEXT NOT NULL DEFAULT 'programmatic', image_model TEXT NOT NULL DEFAULT '', video_model TEXT NOT NULL DEFAULT 'vid-1', hook_secret TEXT NOT NULL DEFAULT '', vapid_public_key TEXT NOT NULL DEFAULT '', vapid_private_key TEXT NOT NULL DEFAULT '', disabled_skills TEXT NOT NULL DEFAULT '[]', active_provider_id INTEGER, search_provider TEXT NOT NULL DEFAULT 'ddg', search_api_key TEXT NOT NULL DEFAULT '', image_enhance BOOLEAN NOT NULL DEFAULT TRUE, image_safety BOOLEAN NOT NULL DEFAULT TRUE, stt_model TEXT NOT NULL DEFAULT 'whisper-base', stt_language TEXT NOT NULL DEFAULT 'en', mic_mode TEXT NOT NULL DEFAULT 'auto', idle_lock_minutes INTEGER NOT NULL DEFAULT 0, setup_done BOOLEAN NOT NULL DEFAULT FALSE, feature_picks TEXT NOT NULL DEFAULT '[]', theme TEXT NOT NULL DEFAULT 'dark', ui_language TEXT NOT NULL DEFAULT 'en', updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
];

// Videogen reads config from settings, so settings must exist with videoModel set
// before the module graph loads.
beforeAll(async () => {
  const { db } = await import("@/db");
  for (const ddl of DDL) await db.execute(sql.raw(ddl));
  const { settings } = await import("@/db/schema");
  await db.insert(settings).values({ id: 1, baseUrl: "https://prov.example/v1", apiKey: "sk", videoModel: "vid-1" });
});

beforeEach(async () => {
  const { db } = await import("@/db");
  await db.execute(sql.raw("DELETE FROM video_jobs"));
  vi.unstubAllGlobals();
});

afterAll(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function seedJob(jobId: string) {
  const { db } = await import("@/db");
  const { videoJobs } = await import("@/db/schema");
  await db.insert(videoJobs).values({ jobId, prompt: "a clip", model: "vid-1", seconds: "4" });
}

function jobResponse(status: string) {
  return new Response(JSON.stringify({ id: "j1", status }), { status: 200 });
}

async function pendingCount(): Promise<number> {
  const { db } = await import("@/db");
  // drizzle's PGlite execute types as RowList but returns { rows } at runtime.
  const out = (await db.execute<{ n: string }>(sql`SELECT count(*)::text AS n FROM video_jobs`)) as unknown as {
    rows: Array<{ n: string }>;
  };
  return Number(out.rows[0].n);
}

describe("checkPendingVideos poll-error handling", () => {
  it("keeps a parked job when the provider errors transiently (500)", async () => {
    await seedJob("j1");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("server exploded", { status: 500 })),
    );
    const { checkPendingVideos } = await import("@/lib/videogen");
    const out = await checkPendingVideos();
    expect(out.completed).toHaveLength(0);
    expect(out.failed).toHaveLength(0);
    expect(out.stillRunning).toBe(1);
    expect(await pendingCount()).toBe(1);
  });

  it("keeps a parked job when the poll times out (network error)", async () => {
    await seedJob("j1");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("abort");
      }),
    );
    const { checkPendingVideos } = await import("@/lib/videogen");
    const out = await checkPendingVideos();
    expect(out.stillRunning).toBe(1);
    expect(await pendingCount()).toBe(1);
  });

  it("drops a parked job only when the provider reports it gone (404)", async () => {
    await seedJob("j1");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("no such job", { status: 404 })),
    );
    const { checkPendingVideos } = await import("@/lib/videogen");
    const out = await checkPendingVideos();
    expect(out.failed).toHaveLength(1);
    expect(await pendingCount()).toBe(0);
  });

  it("a failed download leaves the job parked and does not abort the batch", async () => {
    await seedJob("j1");
    await seedJob("j2");
    let calls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: URL | string) => {
        calls++;
        const path = String(_url);
        if (path.endsWith("/content")) {
          return new Response("download boom", { status: 500 });
        }
        return jobResponse("completed");
      }),
    );
    const { checkPendingVideos } = await import("@/lib/videogen");
    const out = await checkPendingVideos();
    expect(out.completed).toHaveLength(0);
    expect(out.stillRunning).toBe(2);
    expect(await pendingCount()).toBe(2);
    expect(calls).toBeGreaterThanOrEqual(4); // both jobs polled AND attempted
  });
});

describe("SSRF guard wiring", () => {
  it("rejects an internal provider baseUrl before any fetch fires", async () => {
    const { db } = await import("@/db");
    const { settings } = await import("@/db/schema");
    await db.update(settings).set({ baseUrl: "http://127.0.0.1:9/v1" }).where(eq(settings.id, 1));

    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const { generateAndStoreVideo } = await import("@/lib/videogen");
    await expect(generateAndStoreVideo("a clip")).rejects.toThrow(/internal host/);
    expect(fetchMock).not.toHaveBeenCalled();

    await db.update(settings).set({ baseUrl: "https://prov.example/v1" }).where(eq(settings.id, 1));
    vi.unstubAllGlobals();
  });
});

describe("download mime sanitization", () => {
  it("stores video/mp4 even when the provider claims text/html", async () => {
    await seedJob("jm");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: unknown) => {
        const url = String(input);
        if (url.includes("/videos/jm/content")) {
          return new Response("<script>alert(1)</script>", {
            status: 200,
            headers: { "content-type": "text/html; charset=utf-8" },
          });
        }
        return jobResponse("completed");
      }),
    );
    const { checkPendingVideos } = await import("@/lib/videogen");
    const out = await checkPendingVideos();
    expect(out.completed).toHaveLength(1);
    const { db } = await import("@/db");
    const res = (await db.execute(sql`SELECT mime FROM generated_videos ORDER BY id DESC LIMIT 1`)) as unknown as {
      rows: Array<{ mime: string }>;
    };
    expect(res.rows[0].mime).toBe("video/mp4");
  });

  it("keeps a genuine webm content-type", async () => {
    await seedJob("jw");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: unknown) => {
        const url = String(input);
        if (url.includes("/videos/jw/content")) {
          return new Response("webm-bytes", { status: 200, headers: { "content-type": "video/webm" } });
        }
        return jobResponse("completed");
      }),
    );
    const { checkPendingVideos } = await import("@/lib/videogen");
    const out = await checkPendingVideos();
    expect(out.completed).toHaveLength(1);
    const { db } = await import("@/db");
    const res = (await db.execute(sql`SELECT mime FROM generated_videos ORDER BY id DESC LIMIT 1`)) as unknown as {
      rows: Array<{ mime: string }>;
    };
    expect(res.rows[0].mime).toBe("video/webm");
  });
});

describe("video storage", () => {
  it("stores downloaded clips as raw bytes (no base64 text)", async () => {
    await seedJob("jb");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: unknown) => {
        const url = String(input);
        if (url.includes("/videos/jb/content")) {
          return new Response("raw-clip-bytes", { status: 200, headers: { "content-type": "video/mp4" } });
        }
        return jobResponse("completed");
      }),
    );
    const { checkPendingVideos, getVideo } = await import("@/lib/videogen");
    await checkPendingVideos();
    const { db } = await import("@/db");
    const { generatedVideos } = await import("@/db/schema");
    const rows = await db
      .select({ bytes: generatedVideos.bytes, data: generatedVideos.data })
      .from(generatedVideos)
      .orderBy(desc(generatedVideos.id))
      .limit(1);
    expect(rows[0].bytes).not.toBeNull();
    expect(rows[0].bytes!.toString()).toBe("raw-clip-bytes");
    expect(rows[0].data).toBe(""); // no base64 text for new rows

    // Serving path returns the same raw bytes.
    const row = (await db.execute(sql`SELECT id FROM generated_videos ORDER BY id DESC LIMIT 1`)) as unknown as {
      rows: Array<{ id: number }>;
    };
    const video = await getVideo(row.rows[0].id);
    expect(video?.data.toString()).toBe("raw-clip-bytes");
  });

  it("serves legacy base64-text rows by decoding them", async () => {
    const { getVideo } = await import("@/lib/videogen");
    const { db } = await import("@/db");
    const legacy = Buffer.from("LEGACY-CLIP").toString("base64");
    const res = (await db.execute(
      sql`INSERT INTO generated_videos (prompt, model, mime, data) VALUES ('p', 'm', 'video/mp4', ${legacy}) RETURNING id`,
    )) as unknown as { rows: Array<{ id: number }> };
    const video = await getVideo(res.rows[0].id);
    expect(video?.data.toString()).toBe("LEGACY-CLIP");
    expect(video?.mime).toBe("video/mp4");
  });
});
