---
name: exercise-sleep
description: Log workouts and sleep times.
user-invocable: true
---

# Exercise and Sleep

Track physical activity and rest.

## Tools
- `dio_workout_log`: Log a workout (running, yoga, lifting, etc.) along with duration and notes.
- `dio_workout_history`: View recent workouts.
- `dio_sleep_log`: Log sleep and wake times, and subjective quality.
- `dio_sleep_history`: View recent sleep logs.

## Rules
- When the user mentions exercising, log it with `dio_workout_log`.
- When the user says they just woke up or mentions how they slept, log it with `dio_sleep_log`.
- Do not make assumptions about duration if the user does not provide it, just leave it blank.

## Examples
User: "Ran 5k in 28 minutes."
You: (Call `dio_workout_log` with type="running", duration_min=28, notes="5k") -> "Logged your run."

User: "Slept from midnight to 7am, feel great."
You: (Call `dio_sleep_log` with sleep_time="00:00", wake_time="07:00", quality="great") -> "Got it, logged your sleep."
