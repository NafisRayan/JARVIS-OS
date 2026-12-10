# UI polish screenshots — 2026-12-09

Evidence for the critique-fix wave (commits b1620e6, 00560f7, cf33424, 6dab1ae).
Captured live, logged in, real data; settings/todo state restored after each shot.

| File | Shows | Commit |
| --- | --- | --- |
| login.png | Login screen (unchanged layout, gradient CTA now AA-safe) | b1620e6 |
| login-error-danger.png | Wrong passphrase renders in danger red | b1620e6 |
| os-tools-grid.webp | /os tools grid: TopChrome, Clocks (Intl GMT), SoundToggle greys, ViewToggles tokens | b1620e6 |
| os-chat-scrolled-to-latest.png | /os chat opens at the latest exchange (was stuck mid-transcript) | b1620e6 |
| os-chat-new-session-undo.png | TRANSCRIPT CLEARED — UNDO pill in /os | cf33424 |
| os-data-delete-undo.png | "TO-DO DELETED — UNDO" FlashLine pill in My data | cf33424 |
| os-settings-autosave.png | Settings without the SAVE SETTINGS bar; new group blurb | 6dab1ae |
| os-settings-saved-chip.png | Transient "Saved" chip after a field edit (no button clicked) | 6dab1ae |
| os-tools-list.png | Tools overlay list: tokenized greys, placeholder token | b1620e6 |
| basic-chat.webp | /basic transcript: "Ask JARVIS anything" placeholder, deep-gradient user bubble | 00560f7 |
| basic-empty-6cards-undo.png | Empty state: one-line greeting headline, 6 curated cards (was 20), in-flow UNDO pill, neutral history avatars | 00560f7 + a8ff2f4 |
| basic-settings.png | /basic settings: deep-gradient avatar J | 00560f7 |
| basic-settings-two-pane.png | /basic settings rebuilt as two-pane (topic list + live status, one topic pane) | this wave |
| basic-settings-mobile-chips.png | Same page at 390px: chip strip + stacked card, zero overflow | this wave |
| settings-a/b/c/d wireframes | docs/design/wireframes/*.svg — the four options the two-pane build came from | this wave |
| basic-settings-drawer.png | /basic mobile: topics drawer (chat-sidebar pattern) replacing the chip strip | this wave |
| os-settings-two-pane.png | /os settings: same two-pane layout — mono section sidebar + one group at a time | this wave |
| basic-data-reuse.png | /basic data now renders the /os sections (UNDO, status states) — 558-line clone deleted | this wave |
| basic-sidebar-os-link.png | /basic sidebar: new OS UI ↗ row above My data | this wave |
| os-sidebar-logout.png | /os chat sidebar: new LOG OUT row at the bottom | this wave |
| basic-data.png | /basic My data page | 00560f7 |
| basic-voice-onboarding.png | Voice onboarding: decorative gradient dots (brand gradient kept) | 00560f7 |
| basic-voice-picker.png | Voice picker: deep-gradient Confirm CTA | 00560f7 |
| basic-voice-session.png | Voice session: deep-gradient mute/mic pills | 00560f7 |
| os-sound-toggle-on.png | /os chat: SOUND [ON], equalizer bars animating (default now ON) | 479f598 |
| os-sound-off-shared-from-basic.png | /os shows SOUND [OFF] after muting in /basic — one shared preference | 479f598 |
| basic-sound-toggle-on.png | /basic header: new speaker toggle unmuted | 479f598 |
| basic-sound-muted.png | /basic header: speaker muted (grey), persists across reloads | 479f598 |
