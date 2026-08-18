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

import { supabase, now } from "../db/client.js";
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
// Data aggregation
// ---------------------------------------------------------------------------

/**
 * Aggregate confirmation data for all active tasks with sufficient history.
 */
export async function aggregateTaskData(): Promise<AggregatedTaskData[]> {
  const cutoff = new Date(Date.now() - MIN_HISTORY_DAYS * 86400000).toISOString();

  // Get all active tasks
  const { data: tasks, error } = await supabase
    .from("recurring_tasks")
    .select("*")
    .eq("active", true);

  if (error) throw error;

  const results: AggregatedTaskData[] = [];

  for (const task of tasks ?? []) {
    // Get all confirmations for this task
    const { data: confirmations } = await supabase
      .from("confirmations")
      .select("*")
      .eq("recurring_task_id", task.id)
      .order("created_at");

    if (!confirmations || confirmations.length === 0) continue;

    // Check if task has enough history
    const firstConfDate = confirmations[0].created_at;
    if (firstConfDate > cutoff) continue; // Not enough history

    // Calculate status breakdown
    const statusCounts: Record<string, number> = {};
    let total = 0;
    for (const c of confirmations) {
      statusCounts[c.status] = (statusCounts[c.status] ?? 0) + 1;
      total++;
    }

    // Time-of-day breakdown (compute hours in JS)
    const byHour: Record<number, { total: number; confirmed: number }> = {};
    for (const c of confirmations) {
      const hour = new Date(c.scheduled_for).getUTCHours();
      if (!byHour[hour]) byHour[hour] = { total: 0, confirmed: 0 };
      byHour[hour].total++;
      if (c.status === "confirmed") byHour[hour].confirmed++;
    }

    results.push({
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
      first_confirmation_at: firstConfDate,
    });
  }

  return results;
}

/**
 * Aggregate activity log themes — keyword/domain detection
 * over the past 30 days.
 */
export async function aggregateActivityThemes(): Promise<ActivityTheme[]> {
  const since = new Date(Date.now() - 30 * 86400000).toISOString();

  // Get all activity logs from the last 30 days
  const { data: logs, error } = await supabase
    .from("activity_log")
    .select("content, inferred_domain")
    .gte("logged_at", since)
    .order("logged_at", { ascending: false });

  if (error) throw error;
  if (!logs || logs.length === 0) return [];

  // Group by inferred_domain
  const domainGroups: Record<string, { content: string }[]> = {};
  for (const log of logs) {
    const domain = log.inferred_domain ?? "__null__";
    if (!domainGroups[domain]) domainGroups[domain] = [];
    domainGroups[domain].push(log);
  }

  // Simple keyword frequency from recent entries
  const significantWords = new Set([
    "skip", "skipped", "missed", "procrastinat", "tired", "stress",
    "anxious", "happy", "productive", "lazy", "forgot", "overwhelm",
    "motivated", "stuck", "progress", "blocked", "excited",
  ]);

  return Object.entries(domainGroups)
    .sort((a, b) => b[1].length - a[1].length)
    .map(([domain, entries]) => {
      const keywords: Record<string, number> = {};
      const recentEntries = entries.slice(0, 20).map((e) => e.content);

      for (const entry of recentEntries) {
        const words = entry.toLowerCase().split(/\W+/);
        for (const word of words) {
          for (const sig of significantWords) {
            if (word.startsWith(sig)) {
              keywords[sig] = (keywords[sig] ?? 0) + 1;
            }
          }
        }
      }

      return {
        domain: domain === "__null__" ? null : domain,
        keyword_counts: keywords,
        recent_entries: recentEntries,
        entry_count: entries.length,
      };
    });
}

/**
 * Aggregate goal velocity — how long goals have been in their current status.
 */
export async function aggregateGoalVelocity(): Promise<
  Array<{
    id: number;
    topic: string;
    status: string;
    days_in_status: number;
  }>
> {
  const { data: goals, error } = await supabase
    .from("goals")
    .select("id, topic, status, updated_at")
    .not("status", "in", '("done","archived")');

  if (error) throw error;

  return (goals ?? [])
    .map((g) => ({
      id: g.id,
      topic: g.topic,
      status: g.status,
      days_in_status: Math.floor(
        (Date.now() - new Date(g.updated_at).getTime()) / 86400000
      ),
    }))
    .sort((a, b) => b.days_in_status - a.days_in_status);
}

/**
 * Aggregate project velocity — update frequency and staleness.
 */
export async function aggregateProjectVelocity(): Promise<
  Array<{
    id: number;
    name: string;
    status: string;
    update_count_last_30d: number;
    days_since_last_update: number;
  }>
> {
  const since = new Date(Date.now() - 30 * 86400000).toISOString();

  const { data: projects, error } = await supabase
    .from("projects")
    .select("id, name, status")
    .not("status", "in", '("done","archived")');

  if (error) throw error;

  const results = [];

  for (const p of projects ?? []) {
    // Count updates in last 30 days
    const { count } = await supabase
      .from("project_updates")
      .select("id", { count: "exact", head: true })
      .eq("project_id", p.id)
      .gte("logged_at", since);

    // Get most recent update
    const { data: lastUpdate } = await supabase
      .from("project_updates")
      .select("logged_at")
      .eq("project_id", p.id)
      .order("logged_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    results.push({
      id: p.id,
      name: p.name,
      status: p.status,
      update_count_last_30d: count ?? 0,
      days_since_last_update: lastUpdate
        ? Math.floor(
            (Date.now() - new Date(lastUpdate.logged_at).getTime()) / 86400000
          )
        : 999,
    });
  }

  return results.sort((a, b) => b.days_since_last_update - a.days_since_last_update);
}

// ---------------------------------------------------------------------------
// Build the reasoning input (what gets sent to the model)
// ---------------------------------------------------------------------------

/**
 * Assemble all aggregated data into a structured input for the reasoning model.
 * This is summarized numbers/themes, NOT raw row dumps.
 */
export async function buildReasoningInput(): Promise<ReasoningInput> {
  return {
    task_summaries: await aggregateTaskData(),
    activity_themes: await aggregateActivityThemes(),
    goal_velocity: await aggregateGoalVelocity(),
    project_velocity: await aggregateProjectVelocity(),
  };
}

// ---------------------------------------------------------------------------
// Process reasoning output — route through tier system
// ---------------------------------------------------------------------------

/**
 * Process the model's reasoning output, routing each insight
 * through the autonomy tier system.
 */
export async function processReasoningOutput(
  insights: ReasoningOutput[]
): Promise<
  Array<{
    insight: ReasoningOutput;
    action: string;
    reason: string;
  }>
> {
  const results: Array<{
    insight: ReasoningOutput;
    action: string;
    reason: string;
  }> = [];

  for (const insight of insights) {
    if (insight.kind === "task_adjustment" && insight.target_task_id) {
      const result = await applyProposedChange({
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
