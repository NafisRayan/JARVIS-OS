# Feature: Documents (RAG)

**Prerequisites:** authenticated session. Embeddings model blank → keyword search (fallback verified).

## Verified behaviors
1. **API upload:** `POST /api/documents` (multipart) → 201 `{chunks:1}`; listed by `GET /api/documents`
   with size + chunkCount. UI list renders rows with Delete buttons.
2. **Search:** `POST /api/documents/search {query}` → scored keyword results (score 2 for a two-term match).
   (GET returns 405 — POST-only by design.)
3. **RAG via chat:** "Search my documents: secret code word?" → DOCS chip + correct answer `BUMBLEBEE-42`
   from the indexed fixture. `screens/04-rag-retrieval-via-chat.png`.
4. **Limits:** 420 KB text → **413** "file too large (400 KB limit…)"; `.exe` → **400** "Unsupported
   document type…"; unauthenticated → 401.
5. **Delete:** `DELETE /api/documents?id=N` → 200; 404 for unknown id; list empties.
6. **UI error surfacing:** failed upload shows inline message (prior QA-2 fix verified — not silent).

## UI upload caveat (QA-13 → environment artifact, NOT an app bug)
Uploading via the automation tool's file-picker injection fails with "Failed to fetch". Evidence chain:
- CDP-injected `File` has `size: 0` and `.text()` rejects ("permission problems…") — the file reference is
  unreadable in the renderer, so the fetch body cannot be serialized. `screens/02…03-upload-*.png`.
- The same page, same fetch, same endpoint with an **in-page synthesized File** → HTTP 201, chunked, listed.
- The deferred-input-reset fix (prior QA-2) is intact in `DocumentsSection.tsx` for both UIs.
**Conclusion:** real users (OS file picker → valid File handles) are unaffected; fix the *tool* config for
future UI upload tests (e.g., grant `Browser.setFileInputFiles` with readable paths, or drive the picker
via CDP `Input` events). Manual one-shot verification on a headed browser recommended as belt-and-braces.

## Recommendations
- Add `.json` to the UI hint text (accept attribute allows it; hint text lists txt/md/pdf only).
