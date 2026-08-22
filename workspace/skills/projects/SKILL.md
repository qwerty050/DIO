---
name: projects
description: Track projects and log updates.
user-invocable: true
---

# Projects

## Rules
- Projects aren't simple todos — they have multiple steps and a history.
- "Update project X: Y happened" → `dio_project_update` to log progress.
- Valid statuses: planned, in_progress, blocked, done, archived.
