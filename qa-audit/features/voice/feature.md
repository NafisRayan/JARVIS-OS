# Feature: Voice (TTS / STT / sound)

**Prerequisites:** sound ON (default); TTS via Kokoro worker.

## Verified behaviors
1. **READ ALOUD** on an assistant message → `POST /api/tts` → **200** (audio generated; playback itself
   can't be asserted headless). `screens/01-os-read-aloud-tts.png`.
2. **SOUND toggle** (OS header + /basic speaker button share one persisted setting):
   - Click → `SOUND [ON]` ↔ `SOUND [OFF]`, writes `localStorage["jarvis-sound"]`.
   - **Survives full page reload** (verified: `SOUND [OFF] | ls=off` after reload) —
     `screens/02…04-os-sound-*.png`.
   - Restored to ON after testing (as-found).
3. **Auto-speak** replies when sound ON (behavioral claim; verified indirectly via TTS requests firing).
4. **Voice selection:** Settings → Voice lists 6 Kokoro voices; stored legacy `en-GB-RyanNeural` is not
   in `KNOWN_VOICES` → falls back to `bm_daniel` (the JARVIS-style default) — functional but the stale
   value never migrates (**QA-11, low**): UI shows "Daniel" (accurate to behavior), settings row keeps the
   dead value. Evidence: `../settings/screens/08-basic-settings-voice.png` + `src/lib/voices.ts`.

## Not live-exercised (environment-limited)
- **STT input:** headless Chrome has no microphone; native/`Groq` paths unit-covered in `tests/`.
- **Voice conversation mode UI** (mic pill states) — needs a real browser with mic permissions.

## Recommendations
- One-time migration: map `en-GB-RyanNeural` → `bm_daniel` in settings (or clear unknown values on read).
