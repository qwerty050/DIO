/**
 * DIO Reasoning Job
 *
 * Weekly pattern mining over structured + unstructured data.
 * Runs as a cron job (Sunday 3 AM), analyses aggregated data,
 * and produces insights routed through the autonomy tier system.
 *
 * HARD GUARD: Never runs analysis on a task with fewer than
 * 3 weeks (21 days) of confirmation history.
 */

import { all, now } from "../db/client.js";
import { applyProposedChange, type RecurringTask } from "./recurrence.js";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const MIN_HISTORY_DAYS = 21; // 3 weeks

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface AggregatedTaskData {
  task_id: number;
  domain: string;
  description: string;
  autonomy_tier: number;
  total_confirmations: number;
  confirmed_count: number;
  declined_count: number;
  ignored_count: number;
  confirmation_rate: number;
  // Time-of-day analysis
  by_hour: Record<number, { total: number; confirmed: number }>;
  first_confirmation_at: string;
}

export interface ActivityTheme {
  domain: string | null;
  keyword_counts: Record<string, number>;
  recent_entries: string[];
  entry_count: number;
}

export interface ReasoningInput {
  task_summaries: AggregatedTaskData[];
  activity_themes: ActivityTheme[];
  goal_velocity: Array<{
    id: number;
    topic: string;
    status: string;
    days_in_status: number;
  }>;
  project_velocity: Array<{
    id: number;
    name: string;
    status: string;
    update_count_last_30d: number;
    days_since_last_update: number;
  }>;
}

export interface ReasoningOutput {
  kind: "observation" | "task_adjustment" | "new_task";
  target_task_id?: number;
  summary: string;
  evidence: string;
  confidence: number;
  proposed_change?: string;
}

// ---------------------------------------------------------------------------
// Data aggregation — SQL, not raw dumps
// ---------------------------------------------------------------------------

/**
 * Aggregate confirmation data for all active tasks with sufficient history.
 */
export function aggregateTaskData(): AggregatedTaskData[] {
  const cutoff = new Date(Date.now() - MIN_HISTORY_DAYS * 86400000)
    .toISOString()
    .replace("T", " ")
    .slice(0, 19);

  // Get tasks with enough history
  const tasks = all<RecurringTask & { first_conf: string; conf_count: number }>(
    `SELECT rt.*,
            MIN(c.created_at) as first_conf,
            COUNT(c.id) as conf_count
     FROM recurring_tasks rt
     JOIN confirmations c ON c.recurring_task_id = rt.id
     WHERE rt.active = 1
     GROUP BY rt.id
     HAVING MIN(c.created_at) <= @cutoff`,
    { cutoff }
  );

  return tasks.map((task) => {
    // Get confirmation breakdown
    const stats = all<{ status: string; cnt: number }>(
      `SELECT status, COUNT(*) as cnt
       FROM confirmations WHERE recurring_task_id = @task_id
       GROUP BY status`,
      { task_id: task.id }
    );

    const statusCounts: Record<string, number> = {};
    let total = 0;
    for (const s of stats) {
      statusCounts[s.status] = s.cnt;
      total += s.cnt;
    }

    // Time-of-day breakdown
    const byHour: Record<number, { total: number; confirmed: number }> = {};
    const hourData = all<{ hour: number; status: string; cnt: number }>(
      `SELECT CAST(strftime('%H', scheduled_for) AS INTEGER) as hour,
              status, COUNT(*) as cnt
       FROM confirmations WHERE recurring_task_id = @task_id
       GROUP BY hour, status`,
      { task_id: task.id }
    );

    for (const h of hourData) {
      if (!byHour[h.hour]) byHour[h.hour] = { total: 0, confirmed: 0 };
      byHour[h.hour].total += h.cnt;
      if (h.status === "confirmed") byHour[h.hour].confirmed += h.cnt;
    }

    return {
      task_id: task.id,
      domain: task.domain,
      description: task.description,
      autonomy_tier: task.autonomy_tier,
      total_confirmations: total,
      confirmed_count: statusCounts["confirmed"] ?? 0,
      declined_count: statusCounts["declined"] ?? 0,
      ignored_count: statusCounts["ignored"] ?? 0,
      confirmation_rate: total > 0 ? (statusCounts["confirmed"] ?? 0) / total : 0,
      by_hour: byHour,
      first_confirmation_at: task.first_conf,
    };
  });
}

/**
 * Aggregate activity log themes — keyword/domain detection
 * over the past 30 days.
 */
export function aggregateActivityThemes(): ActivityTheme[] {
  const since = new Date(Date.now() - 30 * 86400000)
    .toISOString()
    .replace("T", " ")
    .slice(0, 19);

  // Group by inferred_domain
  const domains = all<{ inferred_domain: string | null; cnt: number }>(
    `SELECT inferred_domain, COUNT(*) as cnt
     FROM activity_log WHERE logged_at >= @since
     GROUP BY inferred_domain
     ORDER BY cnt DESC`,
    { since }
  );

  return domains.map((d) => {
    const entries = all<{ content: string }>(
      `SELECT content FROM activity_log
       WHERE logged_at >= @since AND (inferred_domain IS @domain OR (@domain IS NULL AND inferred_domain IS NULL))
       ORDER BY logged_at DESC LIMIT 20`,
      { since, domain: d.inferred_domain }
    );

    // Simple keyword frequency from recent entries
    const keywords: Record<string, number> = {};
    const significantWords = new Set([
      "skip", "skipped", "missed", "procrastinat", "tired", "stress",
      "anxious", "happy", "productive", "lazy", "forgot", "overwhelm",
      "motivated", "stuck", "progress", "blocked", "excited",
    ]);

    for (const entry of entries) {
      const words = entry.content.toLowerCase().split(/\W+/);
      for (const word of words) {
        for (const sig of significantWords) {
          if (word.startsWith(sig)) {
            keywords[sig] = (keywords[sig] ?? 0) + 1;
          }
        }
      }
    }

    return {
      domain: d.inferred_domain,
      keyword_counts: keywords,
      recent_entries: entries.map((e) => e.content),
      entry_count: d.cnt,
    };
  });
}

/**
 * Aggregate goal velocity — how long goals have been in their current status.
 */
export function aggregateGoalVelocity(): Array<{
  id: number;
  topic: string;
  status: string;
  days_in_status: number;
}> {
  return all(
    `SELECT id, topic, status,
            CAST(julianday('now') - julianday(updated_at) AS INTEGER) as days_in_status
     FROM goals WHERE status NOT IN ('done', 'archived')
     ORDER BY days_in_status DESC`
  );
}

/**
 * Aggregate project velocity — update frequency and staleness.
 */
export function aggregateProjectVelocity(): Array<{
  id: number;
  name: string;
  status: string;
  update_count_last_30d: number;
  days_since_last_update: number;
}> {
  const since = new Date(Date.now() - 30 * 86400000)
    .toISOString()
    .replace("T", " ")
    .slice(0, 19);

  return all(
    `SELECT p.id, p.name, p.status,
            COALESCE(
              (SELECT COUNT(*) FROM project_updates pu
               WHERE pu.project_id = p.id AND pu.logged_at >= @since), 0
            ) as update_count_last_30d,
            COALESCE(
              CAST(julianday('now') - julianday(
                (SELECT MAX(logged_at) FROM project_updates pu WHERE pu.project_id = p.id)
              ) AS INTEGER), 999
            ) as days_since_last_update
     FROM projects p
     WHERE p.status NOT IN ('done', 'archived')
     ORDER BY days_since_last_update DESC`,
    { since }
  );
}

// ---------------------------------------------------------------------------
// Build the reasoning input (what gets sent to the model)
// ---------------------------------------------------------------------------

/**
 * Assemble all aggregated data into a structured input for the reasoning model.
 * This is summarized numbers/themes, NOT raw row dumps.
 */
export function buildReasoningInput(): ReasoningInput {
  return {
    task_summaries: aggregateTaskData(),
    activity_themes: aggregateActivityThemes(),
    goal_velocity: aggregateGoalVelocity(),
    project_velocity: aggregateProjectVelocity(),
  };
}

// ---------------------------------------------------------------------------
// Process reasoning output — route through tier system
// ---------------------------------------------------------------------------

/**
 * Process the model's reasoning output, routing each insight
 * through the autonomy tier system.
 */
export function processReasoningOutput(
  insights: ReasoningOutput[]
): Array<{
  insight: ReasoningOutput;
  action: string;
  reason: string;
}> {
  const results: Array<{
    insight: ReasoningOutput;
    action: string;
    reason: string;
  }> = [];

  for (const insight of insights) {
    if (insight.kind === "task_adjustment" && insight.target_task_id) {
      const result = applyProposedChange({
        task_id: insight.target_task_id,
        proposed_change: insight.proposed_change ?? "{}",
        confidence: insight.confidence,
        summary: insight.summary,
        evidence: insight.evidence,
      });
      results.push({ insight, ...result });
    } else if (insight.kind === "new_task") {
      // New tasks are always Tier 3 — propose and wait
      results.push({
        insight,
        action: "proposed",
        reason: "New task creation requires explicit approval (Tier 3)",
      });
    } else {
      // Observations — just log them
      results.push({
        insight,
        action: "logged",
        reason: "Observation recorded",
      });
    }
  }

  return results;
}
