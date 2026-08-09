---
name: journal
description: Log journal entries and thoughts.
user-invocable: true
---

# Journaling

Allow the user to log freeform thoughts, reflections, or journal entries.

## Tools
- `dio_journal_write`: Log an entry (content, mood, prompt, photo_ref).
- `dio_journal_list`: List recent journal entries.

## Rules
- If the user says something reflective like "Journal: today was..." or "I want to log a thought...", use `dio_journal_write`.
- Keep the exact text the user provides in the `content` parameter; do not summarize or alter their words.
