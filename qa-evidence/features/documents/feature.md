# Feature: Documents (RAG)

**Screens:** `screens/` · **Fixture:** `fixtures/stark-notes.md`

## Covered behaviors
- **API upload (works):** POST `/api/documents` `{name, mime, text}` → 201 `{id, chunks}`; keyword search returns ranked chunk with term-frequency score (verified "repulsor calibration" → score 2).
- **Delete:** `DELETE ?id=` → 200, cascade removes chunks (unit-tested).
- **Chat tool:** `search_documents` registered; ready for grounded Q&A (semantic path requires embeddings model — unit-tested both paths).

## Broken behavior (QA-2, Major)
- **UI upload:** file chosen via "Choose Files" → message stuck at "Indexing stark-notes.md…", **no POST /api/documents ever fires** (network log), unhandled rejection badge in dev overlay. `01-uploaded.png`, `02-doc-listed.png` (empty list), `05-upload-stuck-state.png`
- Suspect: exception in `uploadDoc` after clearing the input value (File read failure in Chromium/CDP), swallowed by `void (async …)()` with no catch → stuck state.
- Server and in-page `fetch` reproduction both work (in-page probe returned 201) — bug is client-handler-specific.

## Edge cases (unit/API)
- 200k-char cap → 413; missing fields → 400; unknown id delete → 404; chunk boundaries; cosine vs keyword ranking (`tests/documents.test.ts`).

## Recommendation
**Fix QA-2 before release.** Add try/catch + error message; move `e.target.value=""` after the async upload completes; add an end-to-end regression test driving the real file input.
