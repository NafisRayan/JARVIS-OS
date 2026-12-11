# Feature: Memory

**Prerequisites:** authenticated session; chat or My Data UI.

## Verified behaviors
1. **Remember via chat:** "Remember that I prefer tea over coffee." → MEMORY chip + confirmation;
   API shows `{content:"User prefers tea over coffee.", source:"agent"}`.
   `screens/01-os-remember-tea.png`.
2. **Manual add:** Data UI "New memory" + REMEMBER → row created with `source:"user"`.
   `../data/screens/09-os-memory-added.png`.
3. **Forget:** Data UI "Forget memory: …" → row deleted after undo expiry (DB-verified).
   Undo pill appears during window; expiry makes deletion permanent.
4. **Injection:** the scheduled digest later included "You prefer tea over coffee." — proof memories are
   injected into agent context. `../scheduled-agents/screens/01-os-report-in-chat.png`.

## Issues
None.

## Recommendations
- Consider surfacing "N memories" counts in the Data nav badges (parity with /basic topic badges).
