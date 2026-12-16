import { beforeAll, afterEach, describe, expect, it, vi } from "vitest";
import { eq, sql } from "drizzle-orm";
import { MAX_PDF_BYTES, MAX_TEXT_BYTES, extractDocumentText } from "@/lib/documents";

/** Build a minimal valid single-page PDF whose visible text is `content`. */
function makePdf(content: string): Uint8Array {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${`BT /F1 12 Tf 72 720 Td (${content}) Tj ET`.length} >>\nstream\nBT /F1 12 Tf 72 720 Td (${content}) Tj ET\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let body = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((obj, i) => {
    offsets.push(body.length);
    body += `${i + 1} 0 obj\n${obj}\nendobj\n`;
  });
  const xrefOffset = body.length;
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) xref += `${String(off).padStart(10, "0")} 00000 n \n`;
  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return new TextEncoder().encode(body + xref + trailer);
}

// vi.hoisted: must run before the hoisted vi.mock loads @/lib/embeddings → @/db.
vi.hoisted(() => {
  process.env.DATABASE_URL = "pglite:";
});

const DDL = [
  `CREATE TABLE settings (id INTEGER PRIMARY KEY DEFAULT 1, base_url TEXT NOT NULL DEFAULT '', api_key TEXT NOT NULL DEFAULT '', model TEXT NOT NULL DEFAULT '', vision_capable BOOLEAN NOT NULL DEFAULT FALSE, tool_capable BOOLEAN NOT NULL DEFAULT TRUE, tts_voice TEXT NOT NULL DEFAULT 'bm_daniel', stt_api_key TEXT NOT NULL DEFAULT '', code_execution BOOLEAN NOT NULL DEFAULT FALSE, rss_feeds TEXT NOT NULL DEFAULT '[]', location TEXT NOT NULL DEFAULT '', embeddings_model TEXT NOT NULL DEFAULT '', vapid_public_key TEXT NOT NULL DEFAULT '', vapid_private_key TEXT NOT NULL DEFAULT '', image_mode TEXT NOT NULL DEFAULT 'programmatic', image_model TEXT NOT NULL DEFAULT '', hook_secret TEXT NOT NULL DEFAULT '', disabled_skills TEXT NOT NULL DEFAULT '[]', active_provider_id INTEGER, search_provider TEXT NOT NULL DEFAULT 'ddg', search_api_key TEXT NOT NULL DEFAULT '', image_enhance BOOLEAN NOT NULL DEFAULT TRUE, image_safety BOOLEAN NOT NULL DEFAULT TRUE, stt_model TEXT NOT NULL DEFAULT 'whisper-base', stt_language TEXT NOT NULL DEFAULT 'en', mic_mode TEXT NOT NULL DEFAULT 'auto', idle_lock_minutes INTEGER NOT NULL DEFAULT 0, setup_done BOOLEAN NOT NULL DEFAULT FALSE, feature_picks TEXT NOT NULL DEFAULT '[]', theme TEXT NOT NULL DEFAULT 'dark', ui_language TEXT NOT NULL DEFAULT 'en', updated_at TIMESTAMPTZ NOT NULL)`,
  `CREATE TABLE documents (id SERIAL PRIMARY KEY, name TEXT NOT NULL, mime TEXT NOT NULL DEFAULT 'text/plain', size INTEGER NOT NULL DEFAULT 0, project_id INTEGER, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  `CREATE TABLE document_chunks (id SERIAL PRIMARY KEY, document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE, content TEXT NOT NULL, embedding JSONB, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
];

vi.mock("@/lib/embeddings", async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return { ...actual, embed: vi.fn() };
});
import { chunkText, embed } from "@/lib/embeddings";
const embedMock = vi.mocked(embed);

let docs: typeof import("@/lib/tools/documents");

beforeAll(async () => {
  const { db } = await import("@/db");
  for (const statement of DDL) {
    await db.execute(sql.raw(statement));
  }
  docs = await import("@/lib/tools/documents");
});

afterEach(() => {
  embedMock.mockReset();
});

describe("document tools", () => {
  it("chunks long text with overlap", () => {
    const text = Array.from({ length: 40 }, (_, i) => `Sentence ${i} has some filler words here. `).join("");
    const chunks = chunkText(text);
    expect(chunks.length).toBeGreaterThan(1);
    // Every chunk respects the size cap and coverage is maintained.
    for (const chunk of chunks) expect(chunk.length).toBeLessThanOrEqual(1000);
    const joined = chunks.join(" ");
    for (const tail of ["Sentence 0", "Sentence 20", "Sentence 39 has"]) {
      expect(joined.includes(tail)).toBe(true);
    }
    // Short text is a single chunk; empty text yields no chunks.
    expect(chunkText("tiny")).toEqual(["tiny"]);
    expect(chunkText("   ")).toEqual([]);
  });

  it("ingests with keyword fallback when no embeddings model", async () => {
    embedMock.mockResolvedValue(null);
    const { id, chunks } = await docs.ingestDocument({
      name: "manual.txt",
      mime: "text/plain",
      text: "The arc reactor requires palladium cores. Refuel the jet boots weekly.",
    });
    expect(chunks).toBe(1);
    const results = await docs.searchDocuments("palladium");
    expect(results.length).toBeGreaterThan(0);
    expect(results[0]).toMatchObject({ documentId: id, documentName: "manual.txt" });
    expect(results[0].content).toContain("palladium");
    // Cleanup for later assertions on lists.
    expect(await docs.deleteDocument(id)).toBe(true);
  });

  it("ranks keyword matches by term frequency and respects k", async () => {
    embedMock.mockResolvedValue(null);
    const a = await docs.ingestDocument({
      name: "a.txt",
      text: "quantum quantum quantum stabilizers engaged",
    });
    const b = await docs.ingestDocument({ name: "b.txt", text: "quantum mentioned once" });
    const results = await docs.searchDocuments("quantum", 1);
    expect(results.length).toBe(1);
    expect(results[0].documentId).toBe(a.id);
    const both = await docs.searchDocuments("quantum", 5);
    expect(both.map((r) => r.documentId)).toEqual([a.id, b.id]);
    await docs.deleteDocument(a.id);
    await docs.deleteDocument(b.id);
  });

  it("ingests with embeddings and searches by cosine similarity", async () => {
    // Fixed 3-dim vectors: topic axis + noise.
    const vectors: Record<string, number[]> = {
      "Space telescopes orbit the sun and photograph distant galaxies.": [1, 0.1, 0],
      "The sourdough starter needs feeding every twelve hours.": [0, 0.1, 1],
    };
    embedMock.mockImplementation(async (texts) => texts.map((t) => vectors[t] ?? [0, 1, 0]));
    const { id } = await docs.ingestDocument({
      name: "astro.txt",
      text: "Space telescopes orbit the sun and photograph distant galaxies.",
    });
    embedMock.mockResolvedValueOnce([[0.9, 0.1, 0]]);
    const hit = await docs.searchDocuments("telescopes in orbit");
    expect(hit.length).toBe(1);
    expect(hit[0].documentId).toBe(id);
    expect(hit[0].score).toBeGreaterThan(0.2);
    // Query orthogonal to stored vectors scores below threshold → no semantic hits.
    embedMock.mockResolvedValueOnce([[0, 0, 1]]);
    const miss = await docs.searchDocuments("sourdough feeding schedule");
    expect(miss.length).toBe(0);
    await docs.deleteDocument(id);
  });

  it("lists documents and deletes with cascade", async () => {
    embedMock.mockResolvedValue(null);
    const a = await docs.ingestDocument({ name: "list-a.txt", text: "alpha content" });
    const b = await docs.ingestDocument({ name: "list-b.txt", text: "beta content" });
    const list = await docs.listDocuments();
    const names = list.filter((d) => [a.id, b.id].includes(d.id)).map((d) => d.name);
    expect(names).toEqual(["list-b.txt", "list-a.txt"]); // newest first
    expect(list.find((d) => d.id === a.id)?.chunkCount).toBe(1);

    expect(await docs.deleteDocument(b.id)).toBe(true);
    expect(await docs.deleteDocument(b.id)).toBe(false);
    const after = await docs.listDocuments();
    expect(after.find((d) => d.id === b.id)).toBeUndefined();
    // Cascade: no orphan chunks remain.
    const { db } = await import("@/db");
    const { documentChunks } = await import("@/db/schema");
    const orphan = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(documentChunks)
      .where(eq(documentChunks.documentId, b.id));
    expect(orphan[0].n).toBe(0);
    await docs.deleteDocument(a.id);
  });
});

describe("extractDocumentText", () => {
  it("extracts text from a minimal valid PDF", async () => {
    const { text } = await extractDocumentText(
      "notes.pdf",
      "application/pdf",
      makePdf("Hello JARVIS document pipeline"),
    );
    expect(text).toContain("Hello JARVIS");
  });

  it("decodes plain text uploads", async () => {
    const raw = new TextEncoder().encode("plain notes\nsecond line");
    const { text } = await extractDocumentText("notes.txt", "text/plain", raw);
    expect(text).toContain("second line");
  });

  it("accepts JSON uploads (pre-multipart contract kept)", async () => {
    const raw = new TextEncoder().encode('{"key": "indexed config"}');
    const byMime = await extractDocumentText("config.json", "application/json", raw);
    expect(byMime.text).toContain("indexed config");
    // Extension fallback: browsers that report an empty/generic mime.
    const byExt = await extractDocumentText("data.json", "", raw);
    expect(byExt.text).toContain("indexed config");
  });

  it("rejects unsupported mime types", async () => {
    await expect(
      extractDocumentText("photo.png", "image/png", new Uint8Array([1, 2, 3])),
    ).rejects.toThrow("Unsupported document type. Upload text, JSON or PDF files.");
  });

  it("rejects garbage PDF bytes with the scanned/corrupted error", async () => {
    await expect(
      extractDocumentText("broken.pdf", "application/pdf", new TextEncoder().encode("not a pdf at all")),
    ).rejects.toThrow("Could not read PDF — it may be scanned images or corrupted.");
  });

  it("exposes the route-level upload limits", () => {
    expect(MAX_PDF_BYTES).toBe(10_000_000);
    expect(MAX_TEXT_BYTES).toBe(400_000);
  });

  it("ingests extracted PDF text end to end", async () => {
    embedMock.mockResolvedValue(null);
    const { text } = await extractDocumentText(
      "report.pdf",
      "application/pdf",
      makePdf("Helicarrier reactor report findings"),
    );
    const { id, chunks } = await docs.ingestDocument({ name: "report.pdf", mime: "application/pdf", text });
    expect(chunks).toBe(1);
    const results = await docs.searchDocuments("helicarrier");
    expect(results.some((r) => r.documentId === id)).toBe(true);
    await docs.deleteDocument(id);
  });
});
