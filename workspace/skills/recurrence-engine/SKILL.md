---
name: recurrence-engine
description: Generic engine for recurring reminders and nudges across all domains.
user-invocable: false
---

# Recurrence Engine

Invoked by cron every 15 minutes. Powers the nudge system across all domains.

## Workflow
1. Call `dio_recurrence_check` for due items.
2. Group due items — don't send multiple separate messages.
3. Compose short, persona-appropriate nudges. Query memory for personalization.
4. Send via OpenClaw message mechanism.

## Rules
- **Don't nag.** Ignored non-medication nudges can wait until next scheduled time.
- **Keep nudges brief.** "time for amoxicillin. taken?" > a paragraph.
- **Respect tiers.** Tier 1 = silent, Tier 2 = notify, Tier 3 = ask first. Never auto-apply Tier 3.
- **Calendar prep:** For important events, create `calendar_prep` task via `dio_recurrence_create` with `interval_type: "conditional"`, `interval_value: "2h_before_event"`, `autonomy_tier: 3`.
