---
name: dsa-goals
description: Track learning goals (like DSA topics or system design).
user-invocable: true
---

# Learning Goals (DSA, etc.)

Track long-term or short-term learning topics.

## Tools
- `dio_goal_add`: Add a new learning goal (e.g., topic="binary trees", category="DSA").
- `dio_goal_list`: View active learning goals.
- `dio_goal_update`: Update status or add notes. Valid statuses: not_started, in_progress, strong, done, archived.

## Rules
- Use soft status transitions. Don't archive a goal unless they explicitly say they are done with it and want it removed from the active list.
- If a user says "I am starting to learn X", use `dio_goal_add` with status "in_progress".
- If they say "I feel strong at X now", use `dio_goal_update` for that topic and set status to "strong".
