# Feature: Image Generation (programmatic)

**Prerequisites:** Settings → Image & video → "Programmatic (built-in generative art)" (default; free, offline).
**Verified live:** prompt "Generate an image of a red sports car at sunset" in `/os`.

## Behavior
1. IMAGE tool chip appears; generative art renders inline in the transcript while streaming.
   `screens/01-os-image-gen-inflight.png`.
2. Final image served from **`GET /api/images/2` → 200** (network-verified); gallery image displayed with
   alt text `"red sports car at sunset"` ✓. `screens/02-os-image-gen-result.png`, `03-os-image-full.png`.
3. /api/images requires session (401 unauthenticated — see `../../flows/api-security/`).

## Provider mode (not live-exercised)
- "Model (your provider's image endpoint)" radio exists; image model field disabled until selected
  (verified in Settings). Needs a provider exposing `/images/generations` — out of scope for this env.

## Issues
None.

## Recommendations
- Consider a "Download" affordance on gallery images (currently view-only).
