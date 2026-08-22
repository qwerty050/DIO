---
name: medication
description: Track medications, doses, and adherence.
user-invocable: true
---

# Medication Tracking

## Rules
- **NEVER guess a dose.** If the user says "add Adderall", ask "What dose?" before calling `dio_med_add`.
- **Never downgrade autonomy tier.** Medication reminders are hardcoded to Tier 3.
- To log a dose, find the medication ID via `dio_med_list` if needed, then call `dio_med_log`.
- Snoozed doses use `dio_med_log` with `status: "snoozed"`.
