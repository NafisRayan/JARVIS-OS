import { NextResponse, connection } from "next/server";
import { cookies } from "next/headers";
import { SESSION_COOKIE, isValidSession } from "@/lib/auth";
import { getVideo } from "@/lib/videogen";

async function requireSession(): Promise<boolean> {
  return isValidSession((await cookies()).get(SESSION_COOKIE)?.value);
}

/** Video responses are served with the same hardening as /api/images: nosniff
 * plus a sandboxed CSP, so stored bytes can never execute same-origin. */
function secureHeaders(mime: string): Record<string, string> {
  return {
    "content-type": mime,
    "x-content-type-options": "nosniff",
    "content-security-policy": "default-src 'none'; sandbox",
  };
}

/** Serve a byte slice for Range requests (Safari requires 206 for seeking);
 * falls back to the full body. */
function rangeResponse(request: Request, mime: string, buf: Buffer): Response {
  const range = request.headers.get("range");
  const match = range ? /^bytes=(\d*)-(\d*)$/.exec(range.trim()) : null;
  if (!match || (match[1] === "" && match[2] === "")) {
    return new Response(new Uint8Array(buf), {
      headers: {
        ...secureHeaders(mime),
        "accept-ranges": "bytes",
        "cache-control": "private, max-age=3600",
      },
    });
  }
  const size = buf.length;
  let start: number;
  let end: number;
  if (match[1] === "") {
    // suffix range: bytes=-N -> last N bytes
    const suffix = Number.parseInt(match[2], 10);
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number.parseInt(match[1], 10);
    end = match[2] === "" || Number.parseInt(match[2], 10) >= size ? size - 1 : Number.parseInt(match[2], 10);
  }
  if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= size) {
    return new Response(null, {
      status: 416,
      headers: { "content-range": `bytes */${size}` },
    });
  }
  return new Response(new Uint8Array(buf.subarray(start, end + 1)), {
    status: 206,
    headers: {
      ...secureHeaders(mime),
      "content-length": String(end - start + 1),
      "content-range": `bytes ${start}-${end}/${size}`,
      "accept-ranges": "bytes",
      "cache-control": "private, max-age=3600",
    },
  });
}

/** Decoded clip buffers, keyed by row id. A <video> element issues several
 * range requests per playback — often in parallel — and each one would
 * otherwise re-read a ~100 MB row. Cap 2 (single user, one or two clips in
 * play); insertion-order Map eviction = least recently used. Rows are
 * immutable once written, so no invalidation hook is needed. */
const decodedCache = new Map<number, { mime: string; buf: Buffer }>();
const DECODED_CACHE_MAX = 2;
const decodeInFlight = new Map<number, Promise<{ mime: string; buf: Buffer } | null>>();

async function getDecodedVideo(id: number): Promise<{ mime: string; buf: Buffer } | null> {
  const hit = decodedCache.get(id);
  if (hit) {
    // Refresh LRU position.
    decodedCache.delete(id);
    decodedCache.set(id, hit);
    return hit;
  }
  // Two concurrent cold requests share one read.
  const inflight = decodeInFlight.get(id);
  if (inflight) return inflight;
  const job = (async () => {
    const video = await getVideo(id);
    if (!video) return null;
    // getVideo returns raw bytes (bytea) for new rows, decoding the legacy
    // base64 column only for pre-bytea rows.
    const entry = { mime: video.mime, buf: video.data };
    decodedCache.set(id, entry);
    while (decodedCache.size > DECODED_CACHE_MAX) {
      const oldest = decodedCache.keys().next().value;
      if (oldest === undefined) break;
      decodedCache.delete(oldest);
    }
    return entry;
  })();
  decodeInFlight.set(id, job);
  try {
    return await job;
  } finally {
    decodeInFlight.delete(id);
  }
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  await connection();
  if (!(await requireSession())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const { id: rawId } = await params;
  const id = Number(rawId);
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "valid id is required" }, { status: 400 });
  }
  const video = await getDecodedVideo(id);
  if (!video) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  const res = rangeResponse(request, video.mime, video.buf);
  if (new URL(request.url).searchParams.get("download") === "1") {
    res.headers.set("content-disposition", `attachment; filename="jarvis-video-${id}.mp4"`);
  }
  return res;
}
