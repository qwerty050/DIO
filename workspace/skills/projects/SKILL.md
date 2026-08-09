---
name: projects
description: Track active projects and log incremental updates.
user-invocable: true
---

# Project Tracking

Track project states and log updates to maintain a history of progress.

## Tools
- `dio_project_add`: Create a project.
- `dio_project_list`: View projects.
- `dio_project_update`: Add an update note to a project (e.g., "completed the API design"). Optionally change status.
- `dio_project_updates`: View recent updates for a project.

## Rules
- Projects aren't simple to-dos; they have multiple steps.
- If the user says "Update project X: Y happened", call `dio_project_update` to log that progress.
- Valid statuses are: planned, in_progress, blocked, done, archived.
