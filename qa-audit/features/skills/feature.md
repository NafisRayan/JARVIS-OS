# Feature: Skills

**Prerequisites:** authenticated session; GitHub reachable.
**State as found:** `algorithmic-art`, `daily-briefing`, `email-triage` (bundled).

## Verified lifecycle (live)
1. **Install from GitHub:** `POST /api/skills {"repo":"anthropics/skills","path":"skills/brand-guidelines/SKILL.md"}`
   → 201 `{"installed":"brand-guidelines"}`; appears in `GET /api/skills` and the Settings list.
2. **Bad repo:** unknown repo → **502** `{"error":"fetch failed: 404 for https://raw.githubusercontent.com/…"}` —
   clear, actionable message ✓.
3. **Unauthenticated install:** 401 ✓.
4. **Disable persists:** `PUT /api/settings {"disabledSkills":"[\"brand-guidelines\"]"}` → GET shows it
   disabled; **re-enable** restores `[]` (prior high-sev QA-1 regression stays fixed; unit suite covers it).
5. **Delete:** `DELETE /api/skills {"name":"brand-guidelines"}` → 200 `{"deleted":…}`; list back to the
   original three ✓.

## Issues
None new.

## Recommendations
- The UI INSTALL button lacks inline feedback on 502 in the OS section (message area exists in /basic) —
  unify error rendering.
