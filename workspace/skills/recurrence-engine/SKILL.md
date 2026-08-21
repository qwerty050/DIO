---
name: recurrence-engine
description: Generic engine for recurring reminders, confirmations, and nudges across all domains.
user-invocable: false
---

# Recurrence Engine

This skill is invoked automatically by cron jobs, not directly by the user. It powers the entire nudge system.

## Tools
- `dio_recurrence_check`: Finds all tasks across all domains that are currently due for a nudge.
- `dio_recurrence_confirm`: Records the user's response to a nudge (confirmed/declined/ignored).
- `dio_recurrence_create`: Creates a new recurring task.
- `dio_recurrence_update`: Updates interval/time settings.

## Workflow (When invoked by cron)
1. Call `dio_recurrence_check`.
2. If there are due items, group them intelligently (don't send 5 separate messages).
3. Compose a short, persona-appropriate nudge message. Before composing, you may use the memory read hook to personalize it if relevant.
4. Send the message to the user via the `openclaw message send` mechanism (or natively if the gateway routes it).

## Rules
- **Do not nag.** If a nudge was ignored and it's not a critical medication, let it be.
- **Keep it brief.** "Time for amoxicillin. Taken?" is better than a paragraph.
- **Respect Autonomy Tiers.** Never attempt to auto-apply Tier 3 changes. Tier 1 is silent, Tier 2 requires a notification, Tier 3 requires asking the user.
- **Calendar prep wiring.** When a calendar event is flagged as important (via the installed `google-workspace` skill), create a `calendar_prep` recurring task via `dio_recurrence_create` with `interval_type: "conditional"`, `interval_value: "2h_before_event"`, and `autonomy_tier: 3`. This replaces the old hardcoded logic — the recurrence engine handles nudging them beforehand.
