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

import { run, get, all, transaction, now } from "../db/client.js";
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
  confirmation_required: number;
  autonomy_tier: number;
  trial_state: "stable" | "trialing" | "reverted";
  previous_value: string | null;
  trial_started_at: string | null;
  revert_count: number;
  active: number;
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
export function checkDueTasks(): DueItem[] {
  clearStaleSleepFlag();
  const currentTime = now();
  const dueTasks: DueItem[] = [];

  // Get all active tasks
  const tasks = all<RecurringTask>(
    `SELECT * FROM recurring_tasks WHERE active = 1 ORDER BY domain, id`
  );

  for (const task of tasks) {
    if (isDue(task, currentTime)) {
      // Check for existing pending confirmation
      const pendingConfirmation = get<Confirmation>(
        `SELECT * FROM confirmations
         WHERE recurring_task_id = @task_id AND status = 'pending'
         ORDER BY scheduled_for DESC LIMIT 1`,
        { task_id: task.id }
      );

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
function isDue(task: RecurringTask, currentTime: string): boolean {
  const nowDate = new Date(currentTime.replace(" ", "T") + "Z");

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
          const alreadyConfirmed = get(
            `SELECT 1 FROM confirmations
             WHERE recurring_task_id = @task_id
               AND scheduled_for LIKE @today_prefix
               AND scheduled_for LIKE @time_suffix
               AND status != 'pending'`,
            {
              task_id: task.id,
              today_prefix: `${todayDate}%`,
              time_suffix: `%${time}%`,
            }
          );
          if (!alreadyConfirmed) return true;
        }
      }
      return false;
    }

    case "every_n_days": {
      const intervalDays = parseInt(task.interval_value, 10);
      if (isNaN(intervalDays) || intervalDays <= 0) return false;

      if (!task.last_triggered_at) return true; // Never triggered

      const lastTriggered = new Date(
        task.last_triggered_at.replace(" ", "T") + "Z"
      );
      const daysSince =
        (nowDate.getTime() - lastTriggered.getTime()) / 86400000;
      return daysSince >= intervalDays;
    }

    case "conditional": {
      // Conditional tasks are checked by domain-specific logic.
      // The recurrence engine just checks if there's no pending confirmation.
      if (!task.last_triggered_at) return true;

      const pending = get(
        `SELECT 1 FROM confirmations
         WHERE recurring_task_id = @task_id AND status = 'pending'`,
        { task_id: task.id }
      );
      return !pending;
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
export function recordConfirmation(params: {
  recurring_task_id: number;
  scheduled_for: string;
  status: "confirmed" | "declined" | "ignored";
  notes?: string;
}): { confirmation_id: number } {
  return transaction(() => {
    // Update any existing pending confirmation for this task
    run(
      `UPDATE confirmations
       SET status = @status, responded_at = @now, notes = @notes
       WHERE recurring_task_id = @task_id AND status = 'pending'`,
      {
        status: params.status,
        now: now(),
        notes: params.notes ?? null,
        task_id: params.recurring_task_id,
      }
    );

    // Create a new confirmation record
    const result = run(
      `INSERT INTO confirmations (recurring_task_id, scheduled_for, status, responded_at, notes)
       VALUES (@task_id, @scheduled_for, @status, @responded_at, @notes)`,
      {
        task_id: params.recurring_task_id,
        scheduled_for: params.scheduled_for,
        status: params.status,
        responded_at: now(),
        notes: params.notes ?? null,
      }
    );

    // Update the task's last_triggered_at
    run(
      `UPDATE recurring_tasks SET last_triggered_at = @now, updated_at = @now
       WHERE id = @id`,
      { now: now(), id: params.recurring_task_id }
    );

    // Check trial state if the task is trialing
    checkTrialState(params.recurring_task_id);

    return { confirmation_id: Number(result.lastInsertRowid) };
  });
}

/**
 * Create a pending confirmation for a due task (called before sending the nudge).
 */
export function createPendingConfirmation(params: {
  recurring_task_id: number;
  scheduled_for: string;
}): { confirmation_id: number } {
  const result = run(
    `INSERT INTO confirmations (recurring_task_id, scheduled_for, status)
     VALUES (@task_id, @scheduled_for, 'pending')`,
    {
      task_id: params.recurring_task_id,
      scheduled_for: params.scheduled_for,
    }
  );

  // Update last_triggered_at
  run(
    `UPDATE recurring_tasks SET last_triggered_at = @now, updated_at = @now
     WHERE id = @id`,
    { now: now(), id: params.recurring_task_id }
  );

  return { confirmation_id: Number(result.lastInsertRowid) };
}

// ---------------------------------------------------------------------------
// Create / update recurring tasks
// ---------------------------------------------------------------------------

/**
 * Create a new recurring task. Respects domain-specific tier rules.
 */
export function createRecurringTask(params: {
  domain: string;
  ref_id?: number;
  description: string;
  interval_type: "fixed_time" | "every_n_days" | "conditional";
  interval_value: string;
  confirmation_required?: boolean;
  autonomy_tier?: number;
  created_by?: "user" | "reasoning_job";
}): { task_id: number } {
  // Force Tier 3 for protected domains
  let tier = params.autonomy_tier ?? 2;
  if (PROTECTED_DOMAINS.has(params.domain)) {
    tier = 3;
  }

  const result = run(
    `INSERT INTO recurring_tasks (domain, ref_id, description, interval_type, interval_value,
       confirmation_required, autonomy_tier, created_by)
     VALUES (@domain, @ref_id, @description, @interval_type, @interval_value,
       @confirmation_required, @autonomy_tier, @created_by)`,
    {
      domain: params.domain,
      ref_id: params.ref_id ?? null,
      description: params.description,
      interval_type: params.interval_type,
      interval_value: params.interval_value,
      confirmation_required: params.confirmation_required !== false ? 1 : 0,
      autonomy_tier: tier,
      created_by: params.created_by ?? "user",
    }
  );

  return { task_id: Number(result.lastInsertRowid) };
}

/**
 * Update a recurring task's interval or settings.
 * Enforces autonomy tier constraints.
 */
export function updateRecurringTask(params: {
  id: number;
  interval_value?: string;
  autonomy_tier?: number;
  active?: boolean;
  description?: string;
}): { updated: boolean; error?: string } {
  const existing = get<RecurringTask>(
    "SELECT * FROM recurring_tasks WHERE id = @id",
    { id: params.id }
  );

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

  const updates: string[] = ["updated_at = @now"];
  const values: Record<string, unknown> = { id: params.id, now: now() };

  if (params.interval_value !== undefined) {
    updates.push("interval_value = @interval_value");
    values.interval_value = params.interval_value;
  }
  if (params.autonomy_tier !== undefined) {
    updates.push("autonomy_tier = @autonomy_tier");
    values.autonomy_tier = params.autonomy_tier;
  }
  if (params.active !== undefined) {
    updates.push("active = @active");
    values.active = params.active ? 1 : 0;
  }
  if (params.description !== undefined) {
    updates.push("description = @description");
    values.description = params.description;
  }

  run(`UPDATE recurring_tasks SET ${updates.join(", ")} WHERE id = @id`, values);
  return { updated: true };
}

// ---------------------------------------------------------------------------
// Autonomy tier enforcement — auto-apply with trial tracking
// ---------------------------------------------------------------------------

/**
 * Apply a proposed change, respecting autonomy tier rules.
 * Returns the action taken.
 */
export function applyProposedChange(params: {
  task_id: number;
  proposed_change: string; // JSON string describing what to change
  confidence: number;
  summary: string;
  evidence?: string;
}): {
  action: "auto_applied" | "notify_applied" | "proposed" | "rejected";
  reason: string;
} {
  const task = get<RecurringTask>(
    "SELECT * FROM recurring_tasks WHERE id = @id",
    { id: params.task_id }
  );

  if (!task) {
    return { action: "rejected", reason: "Task not found" };
  }

  // ABSOLUTE GUARD: Protected domains are always Tier 3
  if (PROTECTED_DOMAINS.has(task.domain)) {
    createProposedInsight({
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
    createProposedInsight({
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
    createProposedInsight({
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
      applyChangeToTask(task, params.proposed_change);
      createProposedInsight({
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
      applyChangeToTask(task, params.proposed_change);
      createProposedInsight({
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
      createProposedInsight({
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
      const trialStart = new Date(task.trial_started_at.replace(" ", "T") + "Z");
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
function applyChangeToTask(task: RecurringTask, proposedChangeJson: string): void {
  const change = JSON.parse(proposedChangeJson);

  transaction(() => {
    // Store previous value for rollback
    run(
      `UPDATE recurring_tasks
       SET previous_value = @prev, trial_state = 'trialing', trial_started_at = @now, updated_at = @now
       WHERE id = @id`,
      {
        prev: task.interval_value,
        now: now(),
        id: task.id,
      }
    );

    // Apply the new value
    if (change.new_time) {
      run(
        `UPDATE recurring_tasks SET interval_value = @val, updated_at = @now WHERE id = @id`,
        { val: change.new_time, now: now(), id: task.id }
      );
    }
    if (change.new_interval) {
      run(
        `UPDATE recurring_tasks SET interval_value = @val, updated_at = @now WHERE id = @id`,
        { val: String(change.new_interval), now: now(), id: task.id }
      );
    }
  });
}

// ---------------------------------------------------------------------------
// Trial state management — rollback logic
// ---------------------------------------------------------------------------

/**
 * Check if a trialing task should be reverted based on confirmation performance.
 * Called after each confirmation is recorded.
 */
function checkTrialState(taskId: number): void {
  const task = get<RecurringTask>(
    "SELECT * FROM recurring_tasks WHERE id = @id",
    { id: taskId }
  );

  if (!task || task.trial_state !== "trialing" || !task.trial_started_at) {
    return;
  }

  // Count confirmations since trial started
  const trialConfirmations = all<Confirmation>(
    `SELECT * FROM confirmations
     WHERE recurring_task_id = @task_id AND created_at >= @since
     ORDER BY created_at`,
    { task_id: taskId, since: task.trial_started_at }
  );

  if (trialConfirmations.length < TRIAL_CONFIRMATION_THRESHOLD) {
    return; // Not enough data yet
  }

  // Calculate confirmation rate during trial
  const trialRate =
    trialConfirmations.filter((c) => c.status === "confirmed").length /
    trialConfirmations.length;

  // Calculate pre-trial rate (up to same number of confirmations before trial)
  const preTrialConfirmations = all<Confirmation>(
    `SELECT * FROM confirmations
     WHERE recurring_task_id = @task_id AND created_at < @before
     ORDER BY created_at DESC LIMIT @limit`,
    {
      task_id: taskId,
      before: task.trial_started_at,
      limit: TRIAL_CONFIRMATION_THRESHOLD,
    }
  );

  const preTrialRate =
    preTrialConfirmations.length > 0
      ? preTrialConfirmations.filter((c) => c.status === "confirmed").length /
        preTrialConfirmations.length
      : 0;

  if (trialRate <= preTrialRate) {
    // Trial didn't improve things — revert
    transaction(() => {
      if (task.previous_value) {
        run(
          `UPDATE recurring_tasks
           SET interval_value = @prev, trial_state = 'reverted',
               revert_count = revert_count + 1, updated_at = @now
           WHERE id = @id`,
          { prev: task.previous_value, now: now(), id: taskId }
        );
      }

      // Log an observation insight about the revert
      createProposedInsight({
        kind: "observation",
        target_task_id: taskId,
        summary: `Reverted change to "${task.description}" — trial confirmation rate (${(trialRate * 100).toFixed(0)}%) did not improve over pre-trial rate (${(preTrialRate * 100).toFixed(0)}%)`,
        confidence: 1.0,
        status: "auto_applied",
      });
    });
  } else {
    // Trial succeeded — make it permanent
    run(
      `UPDATE recurring_tasks
       SET trial_state = 'stable', previous_value = NULL,
           trial_started_at = NULL, updated_at = @now
       WHERE id = @id`,
      { now: now(), id: taskId }
    );
  }
}

// ---------------------------------------------------------------------------
// Proposed insights CRUD
// ---------------------------------------------------------------------------

function createProposedInsight(params: {
  kind: "observation" | "task_adjustment" | "new_task";
  target_task_id?: number;
  summary: string;
  evidence?: string;
  confidence?: number;
  proposed_change?: string;
  status?: string;
}): number {
  const result = run(
    `INSERT INTO proposed_insights (kind, target_task_id, summary, evidence, confidence, proposed_change, status, applied_at)
     VALUES (@kind, @target_task_id, @summary, @evidence, @confidence, @proposed_change, @status, @applied_at)`,
    {
      kind: params.kind,
      target_task_id: params.target_task_id ?? null,
      summary: params.summary,
      evidence: params.evidence ?? null,
      confidence: params.confidence ?? null,
      proposed_change: params.proposed_change ?? null,
      status: params.status ?? "pending",
      applied_at:
        params.status === "auto_applied" ? now() : null,
    }
  );
  return Number(result.lastInsertRowid);
}

/**
 * List pending proposed insights for user review.
 */
export function listPendingInsights(): Array<{
  id: number;
  kind: string;
  summary: string;
  evidence: string | null;
  confidence: number | null;
  proposed_change: string | null;
  created_at: string;
}> {
  return all(
    `SELECT id, kind, summary, evidence, confidence, proposed_change, created_at
     FROM proposed_insights WHERE status = 'pending' ORDER BY created_at DESC`
  );
}

/**
 * Approve a pending insight — apply its proposed change.
 */
export function approveInsight(params: { id: number }): { applied: boolean } {
  const insight = get<{
    id: number;
    kind: string;
    target_task_id: number | null;
    proposed_change: string | null;
    status: string;
  }>(
    "SELECT * FROM proposed_insights WHERE id = @id",
    { id: params.id }
  );

  if (!insight || insight.status !== "pending") {
    return { applied: false };
  }

  return transaction(() => {
    // Apply the change if it's a task adjustment
    if (
      insight.kind === "task_adjustment" &&
      insight.target_task_id &&
      insight.proposed_change
    ) {
      const task = get<RecurringTask>(
        "SELECT * FROM recurring_tasks WHERE id = @id",
        { id: insight.target_task_id }
      );
      if (task) {
        applyChangeToTask(task, insight.proposed_change);
      }
    }

    // Mark as approved
    run(
      `UPDATE proposed_insights SET status = 'approved', applied_at = @now WHERE id = @id`,
      { now: now(), id: params.id }
    );

    return { applied: true };
  });
}

/**
 * Reject a pending insight.
 */
export function rejectInsight(params: { id: number }): { rejected: boolean } {
  const result = run(
    `UPDATE proposed_insights SET status = 'rejected' WHERE id = @id AND status = 'pending'`,
    { id: params.id }
  );
  return { rejected: result.changes > 0 };
}
