---
name: email-triage
description: Triage the inbox into must-reply, read-later and noise with suggested actions.
---

# Email Triage

When asked to triage or go through the inbox:

1. Call list_recent_emails (up to 20).
2. Classify each into: **act** (needs a reply or action this week), **read** (worth knowing), **noise** (newsletters, notifications).
3. For each "act" email, suggest a one-line next step; offer to create a draft with create_email_draft or a todo with add_todo.
4. Reply conversationally in three short spoken groups — never paste full email bodies.
