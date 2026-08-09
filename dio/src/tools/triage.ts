/**
 * DIO Triage & Pending Replies Tools
 *
 * Message triage: classification only — the model decides urgency/relevance.
 * Pending replies: tracks who needs a response.
 *
 * WIRING (§11): When an important pending reply is created, this also creates
 * a recurring_tasks row (domain='relationship', ref_id=pending_replies.id).
 * The recurrence engine picks it up for nudges — no special-case path needed.
 */

import { run, get, all, transaction, now } from "../db/client.js";
import { createRecurringTask } from "./recurrence.js";
import { detectSleepSignal } from "./checkin.js";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface PendingReply {
  id: number;
  contact_name: string;
  channel: string | null;
  message_summary: string | null;
  received_at: string;
  importance: "normal" | "important";
  resolved: number;
  resolved_at: string | null;
}

// ---------------------------------------------------------------------------
// Pending replies
// ---------------------------------------------------------------------------

/**
 * Add a pending reply. If important, also creates a recurring task
 * for the nudge engine to pick up.
 */
export function addPendingReply(params: {
  contact_name: string;
  channel?: string;
  message_summary?: string;
  importance?: "normal" | "important";
}): { reply_id: number; recurring_task_id?: number } {
  return transaction(() => {
    const result = run(
      `INSERT INTO pending_replies (contact_name, channel, message_summary, importance)
       VALUES (@contact_name, @channel, @message_summary, @importance)`,
      {
        contact_name: params.contact_name,
        channel: params.channel ?? null,
        message_summary: params.message_summary ?? null,
        importance: params.importance ?? "normal",
      }
    );

    const replyId = Number(result.lastInsertRowid);
    let recurringTaskId: number | undefined;

    // If important, wire into the nudge system via recurring_tasks
    if (params.importance === "important") {
      const taskResult = createRecurringTask({
        domain: "relationship",
        ref_id: replyId,
        description: `Reply to ${params.contact_name}${params.channel ? ` on ${params.channel}` : ""}`,
        interval_type: "conditional",
        interval_value: "until_resolved",
        confirmation_required: true,
        autonomy_tier: 2,
      });
      recurringTaskId = taskResult.task_id;
    }

    return { reply_id: replyId, recurring_task_id: recurringTaskId };
  });
}

/**
 * List unresolved pending replies.
 */
export function listPendingReplies(params?: {
  importance?: string;
  include_resolved?: boolean;
}): PendingReply[] {
  const conditions: string[] = [];
  const values: Record<string, unknown> = {};

  if (!params?.include_resolved) {
    conditions.push("resolved = 0");
  }
  if (params?.importance) {
    conditions.push("importance = @importance");
    values.importance = params.importance;
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  return all<PendingReply>(
    `SELECT * FROM pending_replies ${where}
     ORDER BY
       CASE importance WHEN 'important' THEN 0 ELSE 1 END,
       received_at DESC`,
    values
  );
}

/**
 * Resolve a pending reply — marks both the reply and its linked
 * recurring task as inactive.
 */
export function resolvePendingReply(params: {
  id: number;
}): { resolved: boolean } {
  return transaction(() => {
    // Mark the reply as resolved
    const result = run(
      `UPDATE pending_replies SET resolved = 1, resolved_at = @now WHERE id = @id`,
      { now: now(), id: params.id }
    );

    // Also deactivate the linked recurring task
    run(
      `UPDATE recurring_tasks SET active = 0, updated_at = @now
       WHERE domain = 'relationship' AND ref_id = @ref_id`,
      { ref_id: params.id, now: now() }
    );

    return { resolved: result.changes > 0 };
  });
}

// ---------------------------------------------------------------------------
// Activity log — catch-all for unstructured input
// ---------------------------------------------------------------------------

/**
 * Log an activity that doesn't fit a structured table.
 * This feeds the reasoning job's pattern detection.
 */
export function logActivity(params: {
  content: string;
  modality?: "text" | "voice" | "photo";
  inferred_domain?: string;
}): { log_id: number } {
  // Check for sleep/wake signals on every unstructured input
  if (params.content && (params.modality === "text" || !params.modality)) {
    detectSleepSignal(params.content);
  }

  const result = run(
    `INSERT INTO activity_log (content, modality, inferred_domain)
     VALUES (@content, @modality, @inferred_domain)`,
    {
      content: params.content,
      modality: params.modality ?? "text",
      inferred_domain: params.inferred_domain ?? null,
    }
  );
  return { log_id: Number(result.lastInsertRowid) };
}
