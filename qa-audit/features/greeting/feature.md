# Feature: Greeting & Empty States

**Prerequisites:** empty transcript; live RSS feeds; authenticated session.

## /basic (works as documented)
- New chat → hero greeting **"Good evening, sir"** + "Ask anything — or start from a card below" +
  4 cards (Image studio · Deep Research · News briefing · Quiz me) + History list.
  `screens/04-basic-new-chat-greeting.png`, `screens/05-basic-greeting-cards.png`.
- Once a conversation starts, the assistant greeting message with **live BBC/Guardian headlines** renders
  in the transcript (`/api/greeting?headlines=1`, HTTP 200, ~0.7s). Evidence: transcript in
  `../chat/screens/13-basic-share-dialog.png` shows the 3-headline greeting.

## /os (QA-08, High — gap)
- After New session **and** on cache-busted first load, the transcript area renders **nothing**: no
  greeting, no suggestion chips, no empty-state guidance.
- Network log confirms **`/api/greeting` is never called from the OS UI** (only `DELETE /api/chat` fires).
- Root cause: greeting fetch exists only in `src/components/basic/chat/ChatView.tsx`; the OS chat has no
  equivalent. README documents the greeting as a first-load feature; the OS is the default surface.
- Evidence: `screens/01-os-new-session-greeting.png` (TRANSCRIPT CLEARED + empty),
  `screens/02-os-greeting-streamed.png` (still empty after 8s),
  `screens/03-os-greeting-after-reload.png` (empty after cache-busted reload).

## Issues
- **QA-08 (High):** default surface lacks the documented greeting + chips; first-run experience is a dead
  black screen. Recommendations: port the greeting/chips component to the OS empty state; regenerate on
  clear as /basic does; add an e2e assert for "empty transcript ⇒ greeting visible" in both UIs.

## Recommendations (minor)
- /basic cards mention News briefing/Quiz me — all four card actions were visually verified; card click
  prefill behavior should get an e2e assert when e2e coverage lands.
