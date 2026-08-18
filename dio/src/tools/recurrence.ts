/**
 * DIO Recurrence Engine
 *
 * The beating heart of DIO's nudge system. Manages recurring tasks,
 * confirmations, and the autonomy tier enforcement logic.
 *
 * This is a GENERIC engine — it handles medications, inventory, habits,
 * relationships, calendar prep, and anything else that recurs. Domain-specific
 * logic stays in domain tools; this engine just manages the recurrence/confirmation cycle.
 *
 * CRITICAL SAFETY RULES:
 * - Tier 1/2 auto-apply NEVER applies to domain='medication'
 * - Max single shift: 2 hours
 * - Max 1 adjustment per task per 7 days
 * - Two reverts → force Tier 3 for all future proposals on that task
 */

import { supabase, now } from "../db/client.js";
import { clearStaleSleepFlag } from "./checkin.js";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface RecurringTask {
  id: number;
  domain: string;
  ref_id: number | null;
  description: string;
  interval_type: "fixed_time" | "every_n_days" | "conditional";
  interval_value: string;
  last_triggered_at: string | null;
  next_trigger_at: string | null;
  confirmation_required: boolean;
  autonomy_tier: number;
  trial_state: "stable" | "trialing" | "reverted";
  previous_value: string | null;
  trial_started_at: string | null;
  revert_count: number;
  active: boolean;
  created_by: "user" | "reasoning_job";
  created_at: string;
  updated_at: string;
}

export interface Confirmation {
  id: number;
  recurring_task_id: number;
  scheduled_for: string;
  responded_at: string | null;
  status: "pending" | "confirmed" | "declined" | "ignored";
  notes: string | null;
  created_at: string;
}

export interface DueItem {
  task: RecurringTask;
  pending_confirmation: Confirmation | null;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const MAX_SHIFT_HOURS = 2;
const MIN_ADJUSTMENT_INTERVAL_DAYS = 7;
const TRIAL_CONFIRMATION_THRESHOLD = 5;
const MAX_REVERTS_BEFORE_TIER3 = 2;

// Domains that are NEVER eligible for Tier 1/2 auto-apply
const PROTECTED_DOMAINS = new Set(["medication"]);

// ---------------------------------------------------------------------------
// Check for due tasks
// ---------------------------------------------------------------------------

/**
 * Query all active recurring tasks that are due for a nudge.
 * Called by the cron job every 15 minutes.
 */
export async function checkDueTasks(): Promise<DueItem[]> {
  await clearStaleSleepFlag();
  const currentTime = now();
  const dueTasks: DueItem[] = [];

  // Get all active tasks
  const { data: tasks, error } = await supabase
    .from("recurring_tasks")
    .select("*")
    .eq("active", true)
    .order("domain")
    .order("id");

  if (error) throw error;

  for (const task of tasks ?? []) {
    if (await isDue(task, currentTime)) {
      // Check for existing pending confirmation
      const { data: pendingConfirmation } = await supabase
        .from("confirmations")
        .select("*")
        .eq("recurring_task_id", task.id)
        .eq("status", "pending")
        .order("scheduled_for", { ascending: false })
        .limit(1)
        .maybeSingle();

      dueTasks.push({
        task,
        pending_confirmation: pendingConfirmation ?? null,
      });
    }
  }

  return dueTasks;
}

/**
 * Determine if a task is currently due based on its interval type.
 */
async function isDue(task: RecurringTask, currentTime: string): Promise<boolean> {
  const nowDate = new Date(currentTime);

  switch (task.interval_type) {
    case "fixed_time": {
      // interval_value is like '08:00' or '08:00,20:00'
      const times = task.interval_value.split(",").map((t) => t.trim());
      const currentHHMM = nowDate.toISOString().slice(11, 16);

      for (const time of times) {
        // Check if we're within 15 minutes of a scheduled time
        const [h, m] = time.split(":").map(Number);
        const scheduledMinutes = h * 60 + m;
        const currentMinutes =
          parseInt(currentHHMM.split(":")[0]) * 60 +
          parseInt(currentHHMM.split(":")[1]);
        const diff = Math.abs(currentMinutes - scheduledMinutes);

        if (diff <= 15 || diff >= 1425) {
          // within 15 min or wrapping midnight
          // Check if already confirmed for this time today
          const todayDate = nowDate.toISOString().slice(0, 10);
          const scheduledTimeStr = `${todayDate}T${time}:00.000Z`;
          const windowStart = new Date(
            new Date(scheduledTimeStr).getTime() - 15 * 60 * 1000
          ).toISOString();
          const windowEnd = new Date(
            new Date(scheduledTimeStr).getTime() + 15 * 60 * 1000
          ).toISOString();

          const { data: alreadyConfirmed } = await supabase
            .from("confirmations")
            .select("id")
            .eq("recurring_task_id", task.id)
            .gte("scheduled_for", windowStart)
            .lte("scheduled_for", windowEnd)
            .neq("status", "pending")
            .limit(1);

          if (!alreadyConfirmed?.length) return true;
        }
      }
      return false;
    }

    case "every_n_days": {
      const intervalDays = parseInt(task.interval_value, 10);
      if (isNaN(intervalDays) || intervalDays <= 0) return false;

      if (!task.last_triggered_at) return true; // Never triggered

      const lastTriggered = new Date(task.last_triggered_at);
      const daysSince =
        (nowDate.getTime() - lastTriggered.getTime()) / 86400000;
      return daysSince >= intervalDays;
    }

    case "conditional": {
      // Conditional tasks are checked by domain-specific logic.
      // The recurrence engine just checks if there's no pending confirmation.
      if (!task.last_triggered_at) return true;

      const { data: pending } = await supabase
        .from("confirmations")
        .select("id")
        .eq("recurring_task_id", task.id)
        .eq("status", "pending")
        .limit(1);

      return !pending?.length;
    }

    default:
      return false;
  }
}

// ---------------------------------------------------------------------------
// Record confirmations
// ---------------------------------------------------------------------------

/**
 * Record a confirmation response for a recurring task.
 */
export async function recordConfirmation(params: {
  recurring_task_id: number;
  scheduled_for: string;
  status: "confirmed" | "declined" | "ignored";
  notes?: string;
}): Promise<{ confirmation_id: number }> {
  // Update any existing pending confirmation for this task
  await supabase
    .from("confirmations")
    .update({
      status: params.status,
      responded_at: now(),
      notes: params.notes ?? null,
    })
    .eq("recurring_task_id", params.recurring_task_id)
    .eq("status", "pending");

  // Create a new confirmation record
  const { data, error } = await supabase
    .from("confirmations")
    .insert({
      recurring_task_id: params.recurring_task_id,
      scheduled_for: params.scheduled_for,
      status: params.status,
      responded_at: now(),
      notes: params.notes ?? null,
    })
    .select("id")
    .single();

  if (error) throw error;

  // Update the task's last_triggered_at
  await supabase
    .from("recurring_tasks")
    .update({ last_triggered_at: now(), updated_at: now() })
    .eq("id", params.recurring_task_id);

  // Check trial state if the task is trialing
  await checkTrialState(params.recurring_task_id);

  return { confirmation_id: data.id };
}

/**
 * Create a pending confirmation for a due task (called before sending the nudge).
 */
export async function createPendingConfirmation(params: {
  recurring_task_id: number;
  scheduled_for: string;
}): Promise<{ confirmation_id: number }> {
  const { data, error } = await supabase
    .from("confirmations")
    .insert({
      recurring_task_id: params.recurring_task_id,
      scheduled_for: params.scheduled_for,
      status: "pending",
    })
    .select("id")
    .single();

  if (error) throw error;

  // Update last_triggered_at
  await supabase
    .from("recurring_tasks")
    .update({ last_triggered_at: now(), updated_at: now() })
    .eq("id", params.recurring_task_id);

  return { confirmation_id: data.id };
}

// ---------------------------------------------------------------------------
// Create / update recurring tasks
// ---------------------------------------------------------------------------

/**
 * Create a new recurring task. Respects domain-specific tier rules.
 */
export async function createRecurringTask(params: {
  domain: string;
  ref_id?: number;
  description: string;
  interval_type: "fixed_time" | "every_n_days" | "conditional";
  interval_value: string;
  confirmation_required?: boolean;
  autonomy_tier?: number;
  created_by?: "user" | "reasoning_job";
}): Promise<{ task_id: number }> {
  // Force Tier 3 for protected domains
  let tier = params.autonomy_tier ?? 2;
  if (PROTECTED_DOMAINS.has(params.domain)) {
    tier = 3;
  }

  const { data, error } = await supabase
    .from("recurring_tasks")
    .insert({
      domain: params.domain,
      ref_id: params.ref_id ?? null,
      description: params.description,
      interval_type: params.interval_type,
      interval_value: params.interval_value,
      confirmation_required: params.confirmation_required !== false,
      autonomy_tier: tier,
      created_by: params.created_by ?? "user",
    })
    .select("id")
    .single();

  if (error) throw error;
  return { task_id: data.id };
}

/**
 * Update a recurring task's interval or settings.
 * Enforces autonomy tier constraints.
 */
export async function updateRecurringTask(params: {
  id: number;
  interval_value?: string;
  autonomy_tier?: number;
  active?: boolean;
  description?: string;
}): Promise<{ updated: boolean; error?: string }> {
  const { data: existing, error: fetchError } = await supabase
    .from("recurring_tasks")
    .select("*")
    .eq("id", params.id)
    .maybeSingle();

  if (fetchError) throw fetchError;

  if (!existing) {
    return { updated: false, error: `Task ${params.id} not found` };
  }

  // GUARD: Never allow lowering tier for protected domains
  if (
    params.autonomy_tier !== undefined &&
    PROTECTED_DOMAINS.has(existing.domain) &&
    params.autonomy_tier < 3
  ) {
    return {
      updated: false,
      error: `Cannot lower autonomy tier for ${existing.domain} domain tasks. Tier 3 is mandatory.`,
    };
  }

  // GUARD: If task has been reverted twice, force Tier 3
  if (
    params.autonomy_tier !== undefined &&
    existing.revert_count >= MAX_REVERTS_BEFORE_TIER3 &&
    params.autonomy_tier < 3
  ) {
    return {
      updated: false,
      error: `Task has been reverted ${existing.revert_count} times. Tier 3 is now required.`,
    };
  }

  const updates: Record<string, unknown> = { updated_at: now() };

  if (params.interval_value !== undefined) updates.interval_value = params.interval_value;
  if (params.autonomy_tier !== undefined) updates.autonomy_tier = params.autonomy_tier;
  if (params.active !== undefined) updates.active = params.active;
  if (params.description !== undefined) updates.description = params.description;

  await supabase
    .from("recurring_tasks")
    .update(updates)
    .eq("id", params.id);

  return { updated: true };
}

// ---------------------------------------------------------------------------
// Autonomy tier enforcement — auto-apply with trial tracking
// ---------------------------------------------------------------------------

/**
 * Apply a proposed change, respecting autonomy tier rules.
 * Returns the action taken.
 */
export async function applyProposedChange(params: {
  task_id: number;
  proposed_change: string; // JSON string describing what to change
  confidence: number;
  summary: string;
  evidence?: string;
}): Promise<{
  action: "auto_applied" | "notify_applied" | "proposed" | "rejected";
  reason: string;
}> {
  const { data: task } = await supabase
    .from("recurring_tasks")
    .select("*")
    .eq("id", params.task_id)
    .maybeSingle();

  if (!task) {
    return { action: "rejected", reason: "Task not found" };
  }

  // ABSOLUTE GUARD: Protected domains are always Tier 3
  if (PROTECTED_DOMAINS.has(task.domain)) {
    await createProposedInsight({
      kind: "task_adjustment",
      target_task_id: params.task_id,
      summary: params.summary,
      evidence: params.evidence,
      confidence: params.confidence,
      proposed_change: params.proposed_change,
      status: "pending",
    });
    return {
      action: "proposed",
      reason: `${task.domain} domain requires explicit approval (Tier 3)`,
    };
  }

  // Check revert count — forced Tier 3 if reverted too many times
  if (task.revert_count >= MAX_REVERTS_BEFORE_TIER3) {
    await createProposedInsight({
      kind: "task_adjustment",
      target_task_id: params.task_id,
      summary: params.summary,
      evidence: params.evidence,
      confidence: params.confidence,
      proposed_change: params.proposed_change,
      status: "pending",
    });
    return {
      action: "proposed",
      reason: `Task has been reverted ${task.revert_count} times — forced to Tier 3`,
    };
  }

  // Validate the change is within bounds
  const boundsCheck = validateChangeBounds(task, params.proposed_change);
  if (!boundsCheck.valid) {
    await createProposedInsight({
      kind: "task_adjustment",
      target_task_id: params.task_id,
      summary: params.summary,
      evidence: params.evidence,
      confidence: params.confidence,
      proposed_change: params.proposed_change,
      status: "pending",
    });
    return { action: "proposed", reason: boundsCheck.reason };
  }

  // Route by tier
  switch (task.autonomy_tier) {
    case 1: {
      // Auto-apply silently
      await applyChangeToTask(task, params.proposed_change);
      await createProposedInsight({
        kind: "task_adjustment",
        target_task_id: params.task_id,
        summary: params.summary,
        evidence: params.evidence,
        confidence: params.confidence,
        proposed_change: params.proposed_change,
        status: "auto_applied",
      });
      return { action: "auto_applied", reason: "Tier 1: auto-applied silently" };
    }

    case 2: {
      // Auto-apply, then notify
      await applyChangeToTask(task, params.proposed_change);
      await createProposedInsight({
        kind: "task_adjustment",
        target_task_id: params.task_id,
        summary: params.summary,
        evidence: params.evidence,
        confidence: params.confidence,
        proposed_change: params.proposed_change,
        status: "auto_applied",
      });
      return {
        action: "notify_applied",
        reason: "Tier 2: auto-applied — user should be notified with undo option",
      };
    }

    case 3:
    default: {
      // Propose and wait
      await createProposedInsight({
        kind: "task_adjustment",
        target_task_id: params.task_id,
        summary: params.summary,
        evidence: params.evidence,
        confidence: params.confidence,
        proposed_change: params.proposed_change,
        status: "pending",
      });
      return { action: "proposed", reason: "Tier 3: waiting for user approval" };
    }
  }
}

/**
 * Validate that a proposed change is within the allowed bounds for auto-apply.
 */
function validateChangeBounds(
  task: RecurringTask,
  proposedChangeJson: string
): { valid: boolean; reason: string } {
  try {
    const change = JSON.parse(proposedChangeJson);

    // Check max shift for time changes
    if (change.new_time && task.interval_type === "fixed_time") {
      const oldTimes = task.interval_value.split(",").map((t) => t.trim());
      const newTimes = (change.new_time as string).split(",").map((t: string) => t.trim());

      for (let i = 0; i < Math.min(oldTimes.length, newTimes.length); i++) {
        const shiftMinutes = timeShiftMinutes(oldTimes[i], newTimes[i]);
        if (Math.abs(shiftMinutes) > MAX_SHIFT_HOURS * 60) {
          return {
            valid: false,
            reason: `Shift of ${Math.abs(shiftMinutes)} minutes exceeds max of ${MAX_SHIFT_HOURS * 60} minutes`,
          };
        }
      }
    }

    // Check adjustment frequency
    if (task.trial_started_at) {
      const trialStart = new Date(task.trial_started_at);
      const daysSinceTrial =
        (Date.now() - trialStart.getTime()) / 86400000;
      if (daysSinceTrial < MIN_ADJUSTMENT_INTERVAL_DAYS) {
        return {
          valid: false,
          reason: `Last adjustment was ${Math.floor(daysSinceTrial)} days ago. Minimum interval is ${MIN_ADJUSTMENT_INTERVAL_DAYS} days.`,
        };
      }
    }

    return { valid: true, reason: "Within bounds" };
  } catch {
    return { valid: false, reason: "Could not parse proposed change" };
  }
}

/**
 * Calculate the time shift in minutes between two HH:MM strings.
 */
function timeShiftMinutes(from: string, to: string): number {
  const [fh, fm] = from.split(":").map(Number);
  const [th, tm] = to.split(":").map(Number);
  return th * 60 + tm - (fh * 60 + fm);
}

/**
 * Apply a change to a task, entering trial state.
 */
async function applyChangeToTask(task: RecurringTask, proposedChangeJson: string): Promise<void> {
  const change = JSON.parse(proposedChangeJson);

  // Store previous value for rollback
  await supabase
    .from("recurring_tasks")
    .update({
      previous_value: task.interval_value,
      trial_state: "trialing",
      trial_started_at: now(),
      updated_at: now(),
    })
    .eq("id", task.id);

  // Apply the new value
  if (change.new_time) {
    await supabase
      .from("recurring_tasks")
      .update({ interval_value: change.new_time, updated_at: now() })
      .eq("id", task.id);
  }
  if (change.new_interval) {
    await supabase
      .from("recurring_tasks")
      .update({ interval_value: String(change.new_interval), updated_at: now() })
      .eq("id", task.id);
  }
}

// ---------------------------------------------------------------------------
// Trial state management — rollback logic
// ---------------------------------------------------------------------------

/**
 * Check if a trialing task should be reverted based on confirmation performance.
 * Called after each confirmation is recorded.
 */
async function checkTrialState(taskId: number): Promise<void> {
  const { data: task } = await supabase
    .from("recurring_tasks")
    .select("*")
    .eq("id", taskId)
    .maybeSingle();

  if (!task || task.trial_state !== "trialing" || !task.trial_started_at) {
    return;
  }

  // Count confirmations since trial started
  const { data: trialConfirmations } = await supabase
    .from("confirmations")
    .select("*")
    .eq("recurring_task_id", taskId)
    .gte("created_at", task.trial_started_at)
    .order("created_at");

  if (!trialConfirmations || trialConfirmations.length < TRIAL_CONFIRMATION_THRESHOLD) {
    return; // Not enough data yet
  }

  // Calculate confirmation rate during trial
  const trialRate =
    trialConfirmations.filter((c) => c.status === "confirmed").length /
    trialConfirmations.length;

  // Calculate pre-trial rate (up to same number of confirmations before trial)
  const { data: preTrialConfirmations } = await supabase
    .from("confirmations")
    .select("*")
    .eq("recurring_task_id", taskId)
    .lt("created_at", task.trial_started_at)
    .order("created_at", { ascending: false })
    .limit(TRIAL_CONFIRMATION_THRESHOLD);

  const preTrialRate =
    preTrialConfirmations && preTrialConfirmations.length > 0
      ? preTrialConfirmations.filter((c) => c.status === "confirmed").length /
        preTrialConfirmations.length
      : 0;

  if (trialRate <= preTrialRate) {
    // Trial didn't improve things — revert
    if (task.previous_value) {
      await supabase
        .from("recurring_tasks")
        .update({
          interval_value: task.previous_value,
          trial_state: "reverted",
          revert_count: (task.revert_count ?? 0) + 1,
          updated_at: now(),
        })
        .eq("id", taskId);
    }

    // Log an observation insight about the revert
    await createProposedInsight({
      kind: "observation",
      target_task_id: taskId,
      summary: `Reverted change to "${task.description}" — trial confirmation rate (${(trialRate * 100).toFixed(0)}%) did not improve over pre-trial rate (${(preTrialRate * 100).toFixed(0)}%)`,
      confidence: 1.0,
      status: "auto_applied",
    });
  } else {
    // Trial succeeded — make it permanent
    await supabase
      .from("recurring_tasks")
      .update({
        trial_state: "stable",
        previous_value: null,
        trial_started_at: null,
        updated_at: now(),
      })
      .eq("id", taskId);
  }
}

// ---------------------------------------------------------------------------
// Proposed insights CRUD
// ---------------------------------------------------------------------------

async function createProposedInsight(params: {
  kind: "observation" | "task_adjustment" | "new_task";
  target_task_id?: number;
  summary: string;
  evidence?: string;
  confidence?: number;
  proposed_change?: string;
  status?: string;
}): Promise<number> {
  const { data, error } = await supabase
    .from("proposed_insights")
    .insert({
      kind: params.kind,
      target_task_id: params.target_task_id ?? null,
      summary: params.summary,
      evidence: params.evidence ?? null,
      confidence: params.confidence ?? null,
      proposed_change: params.proposed_change ?? null,
      status: params.status ?? "pending",
      applied_at: params.status === "auto_applied" ? now() : null,
    })
    .select("id")
    .single();

  if (error) throw error;
  return data.id;
}

/**
 * List pending proposed insights for user review.
 */
export async function listPendingInsights(): Promise<
  Array<{
    id: number;
    kind: string;
    summary: string;
    evidence: string | null;
    confidence: number | null;
    proposed_change: string | null;
    created_at: string;
  }>
> {
  const { data, error } = await supabase
    .from("proposed_insights")
    .select("id, kind, summary, evidence, confidence, proposed_change, created_at")
    .eq("status", "pending")
    .order("created_at", { ascending: false });

  if (error) throw error;
  return data ?? [];
}

/**
 * Approve a pending insight — apply its proposed change.
 */
export async function approveInsight(params: { id: number }): Promise<{ applied: boolean }> {
  const { data: insight } = await supabase
    .from("proposed_insights")
    .select("*")
    .eq("id", params.id)
    .maybeSingle();

  if (!insight || insight.status !== "pending") {
    return { applied: false };
  }

  // Apply the change if it's a task adjustment
  if (
    insight.kind === "task_adjustment" &&
    insight.target_task_id &&
    insight.proposed_change
  ) {
    const { data: task } = await supabase
      .from("recurring_tasks")
      .select("*")
      .eq("id", insight.target_task_id)
      .maybeSingle();

    if (task) {
      await applyChangeToTask(task, insight.proposed_change);
    }
  }

  // Mark as approved
  await supabase
    .from("proposed_insights")
    .update({ status: "approved", applied_at: now() })
    .eq("id", params.id);

  return { applied: true };
}

/**
 * Reject a pending insight.
 */
export async function rejectInsight(params: { id: number }): Promise<{ rejected: boolean }> {
  const { data, error } = await supabase
    .from("proposed_insights")
    .update({ status: "rejected" })
    .eq("id", params.id)
    .eq("status", "pending")
    .select("id");

  if (error) throw error;
  return { rejected: (data?.length ?? 0) > 0 };
}
