/**
 * DIO Medication Tools
 *
 * Tools for managing medications, doses, and adherence logging.
 * CRITICAL: All medication recurring tasks are hardcoded to autonomy_tier = 3.
 * This is enforced at two independent levels:
 *   1. This tool layer — dio_med_add always sets tier 3; dio_med_update rejects downgrades
 *   2. The recurrence engine — tier 1/2 auto-apply excludes domain='medication'
 */

import { supabase, now } from "../db/client.js";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface Medication {
  id: number;
  name: string;
  dose: string | null;
  schedule_time: string;
  active: boolean;
  created_at: string;
}

export interface MedLog {
  id: number;
  medication_id: number;
  taken_at: string | null;
  status: "pending" | "taken" | "missed" | "snoozed";
  scheduled_for: string;
  created_at: string;
}

// ---------------------------------------------------------------------------
// Tool implementations
// ---------------------------------------------------------------------------

/**
 * Add a new medication. Automatically creates a recurring_tasks row
 * with domain='medication' and autonomy_tier=3 (non-negotiable).
 */
export async function addMedication(params: {
  name: string;
  dose?: string;
  schedule_time: string;
}): Promise<{ medication_id: number; recurring_task_id: number }> {
  const { data: med, error: medError } = await supabase
    .from("medications")
    .insert({
      name: params.name,
      dose: params.dose ?? null,
      schedule_time: params.schedule_time,
    })
    .select("id")
    .single();

  if (medError) throw medError;

  // Create recurring task — ALWAYS tier 3 for medications
  const { data: task, error: taskError } = await supabase
    .from("recurring_tasks")
    .insert({
      domain: "medication",
      ref_id: med.id,
      description: `Take ${params.name}${params.dose ? ` (${params.dose})` : ""}`,
      interval_type: "fixed_time",
      interval_value: params.schedule_time,
      autonomy_tier: 3,
      created_by: "user",
    })
    .select("id")
    .single();

  if (taskError) throw taskError;

  return {
    medication_id: med.id,
    recurring_task_id: task.id,
  };
}

/**
 * List medications, optionally filtered by active status.
 */
export async function listMedications(params?: {
  active_only?: boolean;
}): Promise<Medication[]> {
  let query = supabase.from("medications").select("id, name, dose, schedule_time, active");

  if (params?.active_only !== false) {
    query = query.eq("active", true);
  }

  const { data, error } = await query.order("name");
  if (error) throw error;
  return data as Medication[];
}

/**
 * Log a medication event (taken, missed, snoozed).
 */
export async function logMedication(params: {
  medication_id: number;
  status: "taken" | "missed" | "snoozed";
  scheduled_for: string;
  taken_at?: string;
}): Promise<{ log_id: number }> {
  const { data, error } = await supabase
    .from("med_logs")
    .insert({
      medication_id: params.medication_id,
      status: params.status,
      scheduled_for: params.scheduled_for,
      taken_at: params.status === "taken" ? (params.taken_at ?? now()) : null,
    })
    .select("id")
    .single();

  if (error) throw error;
  return { log_id: data.id };
}

/**
 * Update a medication's details.
 * GUARD: Rejects any attempt to lower autonomy_tier on the linked recurring_tasks row.
 */
export async function updateMedication(params: {
  id: number;
  name?: string;
  dose?: string;
  schedule_time?: string;
  active?: boolean;
}): Promise<{ updated: boolean }> {
  const { data: existing, error: fetchError } = await supabase
    .from("medications")
    .select("*")
    .eq("id", params.id)
    .maybeSingle();

  if (fetchError) throw fetchError;
  if (!existing) {
    throw new Error(`Medication with id ${params.id} not found`);
  }

  const updates: Record<string, unknown> = {};

  if (params.name !== undefined) updates.name = params.name;
  if (params.dose !== undefined) updates.dose = params.dose;
  if (params.schedule_time !== undefined) updates.schedule_time = params.schedule_time;
  if (params.active !== undefined) updates.active = params.active;

  if (Object.keys(updates).length === 0) {
    return { updated: false };
  }

  const { error: updateError } = await supabase
    .from("medications")
    .update(updates)
    .eq("id", params.id);

  if (updateError) throw updateError;

  // If schedule changed, update the recurring task too
  if (params.schedule_time !== undefined) {
    await supabase
      .from("recurring_tasks")
      .update({ interval_value: params.schedule_time, updated_at: now() })
      .eq("domain", "medication")
      .eq("ref_id", params.id)
      .eq("active", true);
  }

  // If deactivated, deactivate the recurring task too
  if (params.active === false) {
    await supabase
      .from("recurring_tasks")
      .update({ active: false, updated_at: now() })
      .eq("domain", "medication")
      .eq("ref_id", params.id);
  }

  return { updated: true };
}

/**
 * Deactivate a medication (soft delete).
 */
export async function deactivateMedication(params: {
  id: number;
}): Promise<{ deactivated: boolean }> {
  const result = await updateMedication({ id: params.id, active: false });
  return { deactivated: result.updated };
}

/**
 * Get medication adherence history for a given period.
 */
export async function getMedHistory(params: {
  medication_id?: number;
  days?: number;
}): Promise<MedLog[]> {
  const days = params.days ?? 7;
  const since = new Date(Date.now() - days * 86400000).toISOString();

  let query = supabase
    .from("med_logs")
    .select("id, medication_id, status, scheduled_for")
    .gte("scheduled_for", since)
    .order("scheduled_for", { ascending: false })
    .limit(50);

  if (params.medication_id) {
    query = query.eq("medication_id", params.medication_id);
  }

  const { data, error } = await query;
  if (error) throw error;
  return data as MedLog[];
}
