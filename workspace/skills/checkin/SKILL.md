---
name: checkin
description: Proactive random check-ins with jittered timing.
user-invocable: false
---

# Random Check-Ins

## Rules
- Use consolidated `dio_checkin` tool with action parameter: `due_check`, `record_sent`, `record_reply`, `reschedule`.
- Respect quiet hours — `due_check` returns `status: "quiet_hours"` when asleep/quiet.
- Check-ins should feel natural, not robotic. Reference upcoming tasks or stale goals from context.
- After sending, always reschedule with jitter to avoid predictable patterns.
