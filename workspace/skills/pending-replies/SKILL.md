---
name: pending-replies
description: Manage people and messages that need a reply. Includes triage classification for incoming messages.
user-invocable: true
---

# Pending Replies & Message Triage

Track who the user needs to reply to across different channels, and classify incoming messages.

## Tools
- `dio_pending_reply_add`: Track a needed reply.
- `dio_pending_reply_list`: View unresolved replies.
- `dio_pending_reply_resolve`: Mark as resolved when the user replies.
- `dio_activity_log`: Log informational messages that don't need a reply but are worth tracking.

## Triage Classification (for incoming messages)

When a message arrives (e.g., from the installed `google-workspace` skill), determine what to do:
1. **Spam/Newsletter:** Ignore.
2. **Informational, no action needed:** Ignore, or log to `dio_activity_log` if relevant context for the reasoning job.
3. **Needs a reply or action:** Call `dio_pending_reply_add`.
4. **Contains a specific task:** Use the installed `todo` skill to add it (with appropriate context).

## Rules
- If the user says "Remind me to reply to Mom", call `dio_pending_reply_add` with `contact_name="Mom"` and `importance="important"`.
- If the user says "I just replied to Mom", call `dio_pending_reply_resolve`. This marks it resolved and deactivates any linked nudges.
- You do not need to manually configure the recurring nudge. Setting `importance="important"` when adding automatically handles it.
- If the message requires a response, call `dio_pending_reply_add`. Set `importance="important"` if it's urgent, from a key contact, or time-sensitive.
- If the user explicitly corrects your triage later, that correction will be saved in memory (via the `agent-brain` skill) to improve your future decisions.
