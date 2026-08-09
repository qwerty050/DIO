---
name: medication
description: Track medications, doses, and adherence. Log taken/missed/snoozed doses.
user-invocable: true
---

# Medication Tracking

This skill manages the user's medication schedule and adherence.

## Tools
- `dio_med_add`: Add a new medication. You must provide the name and schedule time. Always ask for the dose if it is not provided before adding.
- `dio_med_list`: List active medications.
- `dio_med_log`: Log that a dose was taken, missed, or snoozed.
- `dio_med_update`: Update a medication's details.
- `dio_med_deactivate`: Stop tracking a medication.
- `dio_med_history`: Check past adherence.

## Rules
- **NEVER guess a dose.** If the user says "add Adderall", you must ask "What dose?" before calling `dio_med_add`.
- **Never downgrade autonomy tier.** The system hardcodes medication reminders to Tier 3 (explicit approval required for changes). Do not attempt to bypass this.
- If the user says they took their meds, find the relevant medication ID via `dio_med_list` (if you don't know it) and call `dio_med_log` with `status: "taken"`.
- If the user asks to snooze, use `dio_med_log` with `status: "snoozed"`.

## Examples
User: "I just took my morning vitamins."
You: (Call `dio_med_list` to find vitamins ID) -> (Call `dio_med_log` for vitamins with status "taken") -> "Got it, logged your morning vitamins."
