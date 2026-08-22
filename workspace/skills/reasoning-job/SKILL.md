---
name: reasoning-job
description: Weekly pattern analysis over habits and confirmation data.
user-invocable: false
---

# Reasoning Job

Invoked by weekly cron (Sunday 3 AM). Mines structured data and activity logs.

## Workflow
1. Call `dio_reasoning_input` for aggregated data.
2. Analyze: low confirmation rates, activity themes, stalled goals/projects.
3. Return JSON array of insight objects (the system routes them to proposed_insights).

## Output Schema
```json
[{ "kind": "observation|task_adjustment|new_task", "target_task_id": null, "summary": "...", "evidence": "...", "confidence": 0.85, "proposed_change": "{...}" }]
```

## Rules
- Be conservative. Never propose medication schedule changes unless asked.
- Use `dio_reasoning_manage` with action `review`/`approve`/`reject` for user-facing insight management.
