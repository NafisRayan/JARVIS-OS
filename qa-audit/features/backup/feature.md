# Feature: Backup & Restore

**Prerequisites:** authenticated session; existing data.
**Verified:**
1. `GET /api/backup` → **200, 63.5 KB JSON** (`version:1, exportedAt, todos[], …`) — download works in-UI
   via DOWNLOAD BACKUP and via curl.
2. **Secrets excluded** as documented: no `apiKey`, no `sttApiKey`, no `hookSecret` in the export
   (spot-checked the JSON head + settings docs).
3. Videos/audio excluded (documented; regenerate-by-design).
4. RESTORE FROM FILE… control present in SYSTEM section (restore flow exercises `POST /api/backup` —
   unit-covered in `tests/backup.test.ts`; destructive by nature so not exercised against live data).
5. Unauthenticated → 401 ✓.

## Issues
None.

## Recommendations
- Document the restore payload schema versioning strategy (v1 today; consider a validation error message
  that names the expected version).
