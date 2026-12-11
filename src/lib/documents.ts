/** Server-side document text extraction: PDF via unpdf, plain text via UTF-8. */
import { extractText, getDocumentProxy } from "unpdf";

export const MAX_PDF_BYTES = 10_000_000; // 10 MB
export const MAX_TEXT_BYTES = 400_000; // 400 KB

/** Extract indexable text from an uploaded document. Throws on unsupported types or unreadable PDFs. */
export async function extractDocumentText(
  name: string,
  mime: string,
  raw: Uint8Array,
): Promise<{ text: string; warning?: string }> {
  if (mime === "application/pdf" || name.toLowerCase().endsWith(".pdf")) {
    try {
      const pdf = await getDocumentProxy(raw);
      const { text } = await extractText(pdf, { mergePages: true });
      return { text: text.trim() };
    } catch {
      throw new Error("Could not read PDF — it may be scanned images or corrupted.");
    }
  }
  // application/json (and .json without a mime) decodes as UTF-8: the pre-
  // multipart flow indexed JSON uploads, and dropping them silently would be
  // a regression.
  if (mime.startsWith("text/") || mime === "application/json" || name.toLowerCase().endsWith(".json")) {
    return { text: new TextDecoder().decode(raw).trim() };
  }
  throw new Error("Unsupported document type. Upload text, JSON or PDF files.");
}
