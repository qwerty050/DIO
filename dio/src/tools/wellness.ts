/**
 * DIO Workout, Sleep, and Mindfulness Tools
 *
 * Logging for exercise, sleep patterns, and mindfulness practices.
 */

import { run, all } from "../db/client.js";

// ============================================================================
// WORKOUT
// ============================================================================

export function logWorkout(params: {
  type?: string;
  duration_min?: number;
  notes?: string;
}): { log_id: number } {
  const result = run(
    `INSERT INTO workout_logs (type, duration_min, notes) VALUES (@type, @duration_min, @notes)`,
    {
      type: params.type ?? null,
      duration_min: params.duration_min ?? null,
      notes: params.notes ?? null,
    }
  );
  return { log_id: Number(result.lastInsertRowid) };
}

export function getWorkoutHistory(params?: { days?: number }): Array<any> {
  const days = params?.days ?? 7;
  const since = new Date(Date.now() - days * 86400000).toISOString().replace("T", " ").slice(0, 19);
  return all(`SELECT * FROM workout_logs WHERE logged_at >= @since ORDER BY logged_at DESC`, { since });
}

// ============================================================================
// SLEEP
// ============================================================================

export function logSleep(params: {
  sleep_time?: string;
  wake_time?: string;
  quality?: string;
}): { log_id: number } {
  const result = run(
    `INSERT INTO sleep_logs (sleep_time, wake_time, quality) VALUES (@sleep_time, @wake_time, @quality)`,
    {
      sleep_time: params.sleep_time ?? null,
      wake_time: params.wake_time ?? null,
      quality: params.quality ?? null,
    }
  );
  return { log_id: Number(result.lastInsertRowid) };
}

export function getSleepHistory(params?: { days?: number }): Array<any> {
  const days = params?.days ?? 7;
  const since = new Date(Date.now() - days * 86400000).toISOString().replace("T", " ").slice(0, 19);
  return all(`SELECT * FROM sleep_logs WHERE logged_at >= @since ORDER BY logged_at DESC`, { since });
}

// ============================================================================
// MINDFULNESS → Provided by installed skill (habit-flow-skill or similar)
// ============================================================================
