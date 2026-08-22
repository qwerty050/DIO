/**
 * DIO Workout, Sleep, and Mindfulness Tools
 *
 * Logging for exercise, sleep patterns, and mindfulness practices.
 */

import { supabase } from "../db/client.js";

// ============================================================================
// WORKOUT
// ============================================================================

export async function logWorkout(params: {
  type?: string;
  duration_min?: number;
  notes?: string;
}): Promise<{ log_id: number }> {
  const { data, error } = await supabase
    .from("workout_logs")
    .insert({
      type: params.type ?? null,
      duration_min: params.duration_min ?? null,
      notes: params.notes ?? null,
    })
    .select("id")
    .single();

  if (error) throw error;
  return { log_id: data.id };
}

export async function getWorkoutHistory(params?: { days?: number }): Promise<Array<any>> {
  const days = params?.days ?? 7;
  const since = new Date(Date.now() - days * 86400000).toISOString();

  const { data, error } = await supabase
    .from("workout_logs")
    .select("id, type, duration_min, notes, logged_at")
    .gte("logged_at", since)
    .order("logged_at", { ascending: false })
    .limit(30);

  if (error) throw error;
  return data ?? [];
}

// ============================================================================
// SLEEP
// ============================================================================

export async function logSleep(params: {
  sleep_time?: string;
  wake_time?: string;
  quality?: string;
}): Promise<{ log_id: number }> {
  const { data, error } = await supabase
    .from("sleep_logs")
    .insert({
      sleep_time: params.sleep_time ?? null,
      wake_time: params.wake_time ?? null,
      quality: params.quality ?? null,
    })
    .select("id")
    .single();

  if (error) throw error;
  return { log_id: data.id };
}

export async function getSleepHistory(params?: { days?: number }): Promise<Array<any>> {
  const days = params?.days ?? 7;
  const since = new Date(Date.now() - days * 86400000).toISOString();

  const { data, error } = await supabase
    .from("sleep_logs")
    .select("id, sleep_time, wake_time, quality, logged_at")
    .gte("logged_at", since)
    .order("logged_at", { ascending: false })
    .limit(30);

  if (error) throw error;
  return data ?? [];
}

// ============================================================================
// MINDFULNESS → Provided by installed skill (habit-flow-skill or similar)
// ============================================================================
