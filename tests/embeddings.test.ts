import { describe, expect, it } from "vitest";
import { chunkText, cosine } from "@/lib/embeddings";

describe("chunkText", () => {
  it("returns empty for empty input", () => {
    expect(chunkText("")).toEqual([]);
    expect(chunkText("   \n  ")).toEqual([]);
  });

  it("keeps short text as a single chunk", () => {
    expect(chunkText("hello world")).toEqual(["hello world"]);
  });

  it("splits long text with overlap", () => {
    const text = Array.from({ length: 40 }, (_, i) => `Sentence number ${i} ends here.`).join(" ");
    const chunks = chunkText(text, 300, 50);
    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(320); // size + slack
      expect(chunk.length).toBeGreaterThan(0);
    }
  });

  it("breaks at sentence boundaries when possible", () => {
    const text = "A.".repeat(200); // many sentence ends within one window
    const chunks = chunkText(text, 200, 20);
    expect(chunks.length).toBeGreaterThan(1);
  });
});

describe("cosine", () => {
  it("identical vectors score 1", () => {
    expect(cosine([1, 2, 3], [1, 2, 3])).toBeCloseTo(1);
  });

  it("orthogonal vectors score 0", () => {
    expect(cosine([1, 0], [0, 1])).toBeCloseTo(0);
  });

  it("opposite vectors score -1", () => {
    expect(cosine([1, 0], [-1, 0])).toBeCloseTo(-1);
  });

  it("zero vector scores 0 without NaN", () => {
    expect(cosine([0, 0], [1, 1])).toBe(0);
  });
});
