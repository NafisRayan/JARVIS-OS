# Flow: Error Paths

**Prerequisites:** authenticated session; configured provider (for provider-failure variants see the
prior audit `../../qa-evidence/features/settings/` — this run exercised the shapes below live).

## Cases & results
1. **Unknown OS hash `#/bogus`** → falls back to the Tools view, no crash, no error banner, URL preserved.
   `screens/01-os-unknown-hash.png`. Acceptable silent fallback.
2. **Empty transcript on OS (QA-08)** — the empty state renders *nothing* (no greeting, no chips, no
   guidance). See `../../features/greeting/feature.md`. UX error-path gap: first-run users see a dead screen.
3. **API validation shapes (all verified live, see `../api-security/flow.md`):**
   - invalid cron → 400 `{error: "invalid cron expression: …"}`
   - missing task name → 400 `{error: "name is required"}`
   - wrong passphrase → 401 `{error: "unauthorized"}`
   - webhook without/wrong secret → 401 `{error: "unauthorized: missing or invalid x-hook-secret header"}`
   - webhook invalid JSON → 400 (after auth)
   - document oversize → 413 `{error: "file too large (400 KB limit …)"}`
   - document bad type → 400 `{error: "Unsupported document type…"}`
   - settings PUT with bad field types → rejected by validation
4. **UI error surfacing:** document-upload failure shows an inline message ("Could not read or upload …:
   Failed to fetch") — errors are visible, not silent (prior QA-2 fix verified present).
5. **Provider errors:** chat route maps 429 → "rate-limited" message, 401 → "check Settings", vision errors
   → "pick a vision-capable model" (code-reviewed in `src/app/api/chat/route.ts`; live 429/401 mapping was
   verified in the prior audit and the mapping code is unchanged).

## Issues
- **QA-09 (high):** the *persistence* failure path is the one error that cannot surface — `saveChat` is
  fire-and-forget with `.catch(() => {})`, so a failed save is invisible to users and logs. See
  `../../features/chat/feature.md`.

## Recommendations
- Log saveChat/hook/automation swallow-points (`console.error` at minimum) so future failures are diagnosable.
