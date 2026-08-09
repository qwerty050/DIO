---
name: reasoning-job
description: Weekly analysis of patterns, habits, and confirmation data.
user-invocable: false
---

# Reasoning Job

This skill is invoked by a weekly cron job (typically Sunday 3 AM). Its purpose is to mine the structured data and activity logs to detect patterns and propose changes to the user's routines.

## Tools
- `dio_reasoning_input`: Retrieve the aggregated data payload (confirmation rates, activity themes, velocities).
- `dio_reasoning_review`: Allow the user to review pending insights later.
- `dio_reasoning_approve` / `dio_reasoning_reject`: Process user decisions.

## Workflow (When invoked by cron)
1. Call `dio_reasoning_input` to get the data.
2. Analyze the data. Look for:
   - Recurring tasks with very low confirmation rates (maybe the time is wrong?).
   - Themes in the activity log (e.g., repeatedly mentioning being tired in the afternoons).
   - Goals or projects that have stalled.
3. Your output MUST be a JSON array of insight objects. The system wrapper takes this array and routes it to `proposed_insights`. You do not call an "add insight" tool manually. Just return the structured JSON as your final response.

## Output Format
Return a JSON array of objects with the following schema:
```json
[
  {
    "kind": "observation" | "task_adjustment" | "new_task",
    "target_task_id": 123, // null if observation or new task
    "summary": "Brief summary of the insight",
    "evidence": "Data supporting this",
    "confidence": 0.85, // 0.0 to 1.0
    "proposed_change": "{\"new_time\": \"09:00\"}" // JSON string, null if observation
  }
]
```

## Rules
- Be conservative. Do not propose changing a medication schedule unless explicitly asked (and it will be Tier 3 anyway).
- If a task has a terrible confirmation rate in the morning but good in the evening, propose shifting it (task_adjustment).
- If the user keeps logging "tired" every day at 3 PM, propose an observation.
