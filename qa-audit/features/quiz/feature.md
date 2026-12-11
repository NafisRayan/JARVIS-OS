# Feature: Quiz Widget

**Prerequisites:** chat with a tools-capable model.
**Verified live:** prompt "Quiz me on world capitals, 3 questions" in `/os`.

## Full loop exercised
1. **Generation:** QUIZ chip + "Here's a quick 3-question quiz…" + interactive widget
   (`World Capitals Medium Quiz`, progress `1 / 3`). `screens/01-os-quiz-generated.png`.
2. **Q1 correct:** clicking "C. Canberra" enables Next; `screens/02-os-quiz-q1-answered.png`.
3. **Q2 navigation:** Back enabled after Q1; Next disabled until answered (`screens/03-os-quiz-q2.png`).
4. **Wrong answer:** "A. Toronto" → option marks **✕ Not quite**, correct option marks **✓ Right answer**
   with an explanation paragraph; score updates `✕ 1 ✓ 1`; options disable.
   `screens/04-os-quiz-q2-wrong-answer.png`.
5. **Q3 + finish:** answer Cairo → **Finish** → results screen: "👏 2 / 3 correct — Solid work." +
   **Try again** button (resets widget). `screens/05…06-os-quiz-*.png`.
6. **Restore:** quiz widgets from past sessions re-render interactive with full state (verified on the
   restored NestJS quiz at audit start: `../chat/screens/01-os-chat-restored-session-top.png`).

## Issues
- **Automation note:** clicking quiz buttons via accessibility refs was flaky because the widget re-renders
  on every answer (refs go stale); native DOM clicks worked reliably. Not a user-facing bug, but any
  e2e suite should click by text within the last article.
- Prior-run observation: a restored quiz showed "D. @Provide" mid-state before scroll — consistent with
  the widget remembering the user's last question, not a defect.

## Recommendations
- Keyboard support for the widget (option buttons are real `<button>`s ✓ — verify arrow-key flow in a
  manual SR pass).
