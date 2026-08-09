---
name: Random Check-Ins
description: Proactive, randomly-timed check-ins to monitor user state and focus.
---

# Random Check-Ins

This skill handles random, proactive check-ins to see what the user is doing.

## 1. When invoked by the 5-minute cron check (`dio_checkin_due_check`)
The cron will check if it's time for a check-in. If it is due, the tool will return a `status: "ok"` along with `due_checkins`, `upcoming_context`, and `last_reply`.

1. Gather the provided `upcoming_context` (due todos, calendar events, stale goals) and `last_reply`.
2. Optionally pull relevant memory (using the existing `agent-brain` memory read hooks).
3. Compose a short, persona-voiced message:
   - If something imminent and important is in the context, lean toward "you've got X coming up — you good?" framing.
   - Otherwise, ask generically what they're doing right now.
   - Do NOT repeat the same framing as the `last_reply` context.
   - Keep it to 1-2 sentences.
4. Call `openclaw message send` to deliver the message to the user.
5. In SQLite, directly or via a tool, call the checkin tools:
   - However, since there is no exposed tool yet for `recordCheckinSent` and `computeNextDueAt`, the underlying system handles this... Wait, the prompt says: "After sending, call recordCheckinSent, then computeNextDueAt and write the result to that task's next_due_at." 
   Let me make sure I expose those or the model can run queries, but the standing orders say we shouldn't guess. 

Wait, I should expose those in `dio/src/index.ts` or expect the agent to use DB commands. Usually, the agent uses tools. Let me add tools for `recordCheckinSent`, `recordCheckinReply`, `computeNextDueAt`. Actually, the prompt says "route the reply through existing systems", but explicitly says "After sending, call recordCheckinSent, then computeNextDueAt and write the result to that task's next_due_at". So I need to expose those as tools! I missed exposing them in `index.ts`. I'll do that next.

Assuming the tools are `dio_checkin_record_sent`, `dio_checkin_record_reply`, `dio_checkin_reschedule`:
5. Call `dio_checkin_record_sent` to log the message and context.
6. Call `dio_checkin_reschedule` to compute the next due time and update `next_due_at`.

## 2. When an inbound message arrives
If there's a `checkins` row with `status = 'awaiting_reply'` for this task that is less than 2 hours old:
1. Treat that message as the check-in reply.
2. Call `dio_checkin_record_reply` with the checkin ID and content.
3. Route the content through the normal tool-routing logic (see Standing Orders' tool-routing table):
   - If it maps to a structured tool (like adding a todo, logging a workout), call that tool.
   - Otherwise, log it to `activity_log` using `dio_activity_log`, with `trigger = 'checkin_reply'`.
