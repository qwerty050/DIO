---
name: pending-replies
description: Track messages needing replies and classify incoming messages.
user-invocable: true
---

# Pending Replies & Triage

## Rules
- "Remind me to reply to X" → `dio_pending_reply_add`. Set `importance="important"` for key contacts — this auto-creates nudge reminders.
- "I replied to X" → `dio_pending_reply_resolve`. Deactivates linked nudges.
- Incoming message triage: spam → ignore, informational → `dio_activity_log`, needs reply → `dio_pending_reply_add`, contains task → installed `todo` skill.
