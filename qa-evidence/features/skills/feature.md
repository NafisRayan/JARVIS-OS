# Feature: Skills

**Screens:** `screens/`

## Covered behaviors
- **List:** GET `/api/skills` → installed skills + disabled names. Three present at audit: algorithmic-art (installed live from `anthropics/skills`), daily-briefing, email-triage (bundled). `01-skills-section.png`
- **Install via UI:** `open-jarvis/OpenJarvis` (no root SKILL.md) → clear error surfaced: `fetch failed: 404 for https://raw.githubusercontent.com/open-jarvis/OpenJarvis/main/SKILL.md`. `03-install-result.png`
- **Install via API:** `anthropics/skills` + path → 201 `{"installed":"algorithmic-art"}`; re-install idempotent (201 again); root-less repo → 502 with the exact URL (negative evidence `05-install-reinstall-ok.png`).
- **Disable toggle:** UI checkbox updates local state + message ("algorithmic-art disabled") — **but persistence broken by QA-1** (`settings.disabledSkills` dropped by the PUT allowlist; `GET /api/settings` confirmed `"disabledSkills":"[]"` after toggle). `04-skill-disabled.png`
- **Tool mapping:** `skill_<name>` tools built from enabled skills (unit-tested registry inventory + enable/disable switching).

## Edge cases
- Name slugification (`Daily Briefing!` → `skill_daily_briefing`) — unit-tested.
- Missing dir → empty list (unit-tested); invalid SKILL.md (no frontmatter) → skipped (unit-tested).
- Path traversal guarded on DELETE (no `/`, `\`, `..`).

## Recommendation
Fix QA-1 to make disable persistence real; add a UI regression test for the toggle roundtrip.
