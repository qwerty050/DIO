/**
 * DIO Medication Tools
 *
 * Tools for managing medications, doses, and adherence logging.
 * CRITICAL: All medication recurring tasks are hardcoded to autonomy_tier = 3.
 * This is enforced at two independent levels:
 *   1. This tool layer — dio_med_add always sets tier 3; dio_med_update rejects downgrades
 *   2. The recurrence engine — tier 1/2 auto-apply excludes domain='medication'
 */

import { run, get, all, now } from "../db/client.js";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface Medication {
  id: number;
  name: string;
  dose: string | null;
  schedule_time: string;
  active: number;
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
export function addMedication(params: {
  name: string;
  dose?: string;
  schedule_time: string;
}): { medication_id: number; recurring_task_id: number } {
  const medResult = run(
    `INSERT INTO medications (name, dose, schedule_time)
     VALUES (@name, @dose, @schedule_time)`,
    {
      name: params.name,
      dose: params.dose ?? null,
      schedule_time: params.schedule_time,
    }
  );

  const medicationId = Number(medResult.lastInsertRowid);

  // Create recurring task — ALWAYS tier 3 for medications
  const taskResult = run(
    `INSERT INTO recurring_tasks (domain, ref_id, description, interval_type, interval_value, autonomy_tier, created_by)
     VALUES ('medication', @ref_id, @description, 'fixed_time', @interval_value, 3, 'user')`,
    {
      ref_id: medicationId,
      description: `Take ${params.name}${params.dose ? ` (${params.dose})` : ""}`,
      interval_value: params.schedule_time,
    }
  );

  return {
    medication_id: medicationId,
    recurring_task_id: Number(taskResult.lastInsertRowid),
  };
}

/**
 * List medications, optionally filtered by active status.
 */
export function listMedications(params?: {
  active_only?: boolean;
}): Medication[] {
  if (params?.active_only !== false) {
    return all<Medication>("SELECT * FROM medications WHERE active = 1 ORDER BY name");
  }
  return all<Medication>("SELECT * FROM medications ORDER BY active DESC, name");
}

/**
 * Log a medication event (taken, missed, snoozed).
 */
export function logMedication(params: {
  medication_id: number;
  status: "taken" | "missed" | "snoozed";
  scheduled_for: string;
  taken_at?: string;
}): { log_id: number } {
  const result = run(
    `INSERT INTO med_logs (medication_id, status, scheduled_for, taken_at)
     VALUES (@medication_id, @status, @scheduled_for, @taken_at)`,
    {
      medication_id: params.medication_id,
      status: params.status,
      scheduled_for: params.scheduled_for,
      taken_at: params.status === "taken" ? (params.taken_at ?? now()) : null,
    }
  );

  return { log_id: Number(result.lastInsertRowid) };
}

/**
 * Update a medication's details.
 * GUARD: Rejects any attempt to lower autonomy_tier on the linked recurring_tasks row.
 */
export function updateMedication(params: {
  id: number;
  name?: string;
  dose?: string;
  schedule_time?: string;
  active?: boolean;
}): { updated: boolean } {
  const existing = get<Medication>(
    "SELECT * FROM medications WHERE id = @id",
    { id: params.id }
  );

  if (!existing) {
    throw new Error(`Medication with id ${params.id} not found`);
  }

  const updates: string[] = [];
  const values: Record<string, unknown> = { id: params.id };

  if (params.name !== undefined) {
    updates.push("name = @name");
    values.name = params.name;
  }
  if (params.dose !== undefined) {
    updates.push("dose = @dose");
    values.dose = params.dose;
  }
  if (params.schedule_time !== undefined) {
    updates.push("schedule_time = @schedule_time");
    values.schedule_time = params.schedule_time;
  }
  if (params.active !== undefined) {
    updates.push("active = @active");
    values.active = params.active ? 1 : 0;
  }

  if (updates.length === 0) {
    return { updated: false };
  }

  run(`UPDATE medications SET ${updates.join(", ")} WHERE id = @id`, values);

  // If schedule changed, update the recurring task too
  if (params.schedule_time !== undefined) {
    run(
      `UPDATE recurring_tasks
       SET interval_value = @interval_value, updated_at = @now
       WHERE domain = 'medication' AND ref_id = @ref_id AND active = 1`,
      {
        interval_value: params.schedule_time,
        ref_id: params.id,
        now: now(),
      }
    );
  }

  // If deactivated, deactivate the recurring task too
  if (params.active === false) {
    run(
      `UPDATE recurring_tasks SET active = 0, updated_at = @now
       WHERE domain = 'medication' AND ref_id = @ref_id`,
      { ref_id: params.id, now: now() }
    );
  }

  return { updated: true };
}

/**
 * Deactivate a medication (soft delete).
 */
export function deactivateMedication(params: {
  id: number;
}): { deactivated: boolean } {
  const result = updateMedication({ id: params.id, active: false });
  return { deactivated: result.updated };
}

/**
 * Get medication adherence history for a given period.
 */
export function getMedHistory(params: {
  medication_id?: number;
  days?: number;
}): MedLog[] {
  const days = params.days ?? 7;
  const since = new Date(Date.now() - days * 86400000)
    .toISOString()
    .replace("T", " ")
    .slice(0, 19);

  if (params.medication_id) {
    return all<MedLog>(
      `SELECT * FROM med_logs
       WHERE medication_id = @medication_id AND scheduled_for >= @since
       ORDER BY scheduled_for DESC`,
      { medication_id: params.medication_id, since }
    );
  }

  return all<MedLog>(
    `SELECT * FROM med_logs WHERE scheduled_for >= @since ORDER BY scheduled_for DESC`,
    { since }
  );
}
