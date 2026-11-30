# Feature: Code execution (run_code)

**Screens:** `screens/`

## Covered behaviors
- Opt-in toggle "Allow code execution" in Settings (on during audit).
- Chat: "Use the run_code tool to compute 2 to the power of 20" → correct answer 1,048,576 delivered. `01-run-code.png`
- Unit-tested directly against a real Node subprocess:
  - stdout capture (`console.log(2+2)` → "4")
  - thrown errors captured as `{error: "…"}` instead of tool failure
  - absence of the tool when toggle off (`tests/chat-tools.test.ts`)

## Edge cases
- 10s timeout kills runaway code (unit-verified logic; live long-run not exercised to avoid wasting time).
- Port-80-style bad code → stderr surfaced truncated to 1000 chars.

## Security note
`run_code` executes arbitrary JS on the server host with user-level privileges. Single-user, local, passphrase-gated — acceptable per design, but must stay OFF for any multi-user deployment.
