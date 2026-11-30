// vi.hoisted: runs before static imports load @/lib/settings → @/db.
vi.hoisted(() => {
  process.env.DATABASE_URL = "pglite:";
});

vi.mock("@/lib/settings", () => ({
  getSettings: async () => ({ imageMode: "programmatic" }),
}));

import { beforeAll, describe, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import {
  deleteImage,
  generateAndStoreImage,
  generateProgrammaticSvg,
  getImage,
  listImages,
} from "@/lib/imagegen";

const DDL = `CREATE TABLE generated_images (id SERIAL PRIMARY KEY, prompt TEXT NOT NULL, mode TEXT NOT NULL, mime TEXT NOT NULL, data TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`;

beforeAll(async () => {
  const { db } = await import("@/db");
  await db.execute(sql.raw(DDL));
});

describe("generateProgrammaticSvg", () => {
  it("is deterministic for the same prompt", () => {
    expect(generateProgrammaticSvg("a neon cat")).toBe(generateProgrammaticSvg("a neon cat"));
  });

  it("differs for different prompts", () => {
    expect(generateProgrammaticSvg("a neon cat")).not.toBe(generateProgrammaticSvg("a neon bat"));
  });

  it("returns SVG markup", () => {
    expect(generateProgrammaticSvg("sunrise over mountains")).toContain("<svg");
    expect(generateProgrammaticSvg("sunrise over mountains")).toMatch(/<\/svg>\s*$/);
  });

  it("strips HTML-unsafe characters from the prompt footer", () => {
    const svg = generateProgrammaticSvg('<script>alert("x")</script>');
    const footer = svg.match(/<text[^>]*>([^<]*)<\/text>/)?.[1] ?? "";
    expect(footer).not.toContain("<");
    expect(footer).not.toContain(">");
    expect(footer).toContain('alert("x")');
  });

  it("passes size through unsanitized", () => {
    expect(generateProgrammaticSvg("ok", 256)).toContain('width="256"');
  });
});

describe("generateAndStoreImage", () => {
  it("clamps size to [128, 1024] before storing", async () => {
    const small = await generateAndStoreImage("tiny", "10x10");
    expect((await getImage(small.id))!.data).toContain('width="128"');
    const huge = await generateAndStoreImage("huge", "99999x99999");
    expect((await getImage(huge.id))!.data).toContain('width="1024"');
  });

  it("stores a row and returns a chat-renderable url", async () => {
    const { db } = await import("@/db");

    const created = await generateAndStoreImage("crimson dreams");
    expect(created.url).toBe(`/api/images/${created.id}`);
    expect(created.mode).toBe("programmatic");
    expect(created.mime).toBe("image/svg+xml");

    const stored = await getImage(created.id);
    expect(stored).not.toBeNull();
    expect(stored!.mime).toBe("image/svg+xml");
    expect(stored!.data).toContain("<svg");

    const listed = await listImages();
    const entry = listed.find((i) => i.id === created.id);
    expect(entry).toBeDefined();
    expect(entry!.prompt).toBe("crimson dreams");
    expect(entry!.url).toBe(created.url);
    expect(entry!.createdAt).toBeTruthy();

    expect(await deleteImage(created.id)).toBe(true);
    expect(await getImage(created.id)).toBeNull();
    expect(await deleteImage(created.id)).toBe(false);

    // Row really gone from db.
    // Runtime returns {rows:[...]} though drizzle's type says RowList — loosen it.
    const rows = (await db.execute(
      sql`SELECT id FROM generated_images WHERE id = ${created.id}`,
    )) as unknown as { rows: Array<{ id: number }> };
    expect(rows.rows.length).toBe(0);
  });
});
