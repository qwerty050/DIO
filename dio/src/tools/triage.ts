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

import { supabase, now } from "../db/client.js";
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
  resolved: boolean;
  resolved_at: string | null;
}

// ---------------------------------------------------------------------------
// Pending replies
// ---------------------------------------------------------------------------

/**
 * Add a pending reply. If important, also creates a recurring task
 * for the nudge engine to pick up.
 */
export async function addPendingReply(params: {
  contact_name: string;
  channel?: string;
  message_summary?: string;
  importance?: "normal" | "important";
}): Promise<{ reply_id: number; recurring_task_id?: number }> {
  const { data, error } = await supabase
    .from("pending_replies")
    .insert({
      contact_name: params.contact_name,
      channel: params.channel ?? null,
      message_summary: params.message_summary ?? null,
      importance: params.importance ?? "normal",
    })
    .select("id")
    .single();

  if (error) throw error;

  const replyId = data.id;
  let recurringTaskId: number | undefined;

  // If important, wire into the nudge system via recurring_tasks
  if (params.importance === "important") {
    const taskResult = await createRecurringTask({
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
}

/**
 * List unresolved pending replies.
 */
export async function listPendingReplies(params?: {
  importance?: string;
  include_resolved?: boolean;
}): Promise<PendingReply[]> {
  let query = supabase.from("pending_replies").select("id, contact_name, channel, importance, received_at");

  if (!params?.include_resolved) {
    query = query.eq("resolved", false);
  }
  if (params?.importance) {
    query = query.eq("importance", params.importance);
  }

  // 'important' < 'normal' alphabetically, so ascending order puts important first
  const { data, error } = await query
    .order("importance")
    .order("received_at", { ascending: false });

  if (error) throw error;
  return data as PendingReply[];
}

/**
 * Resolve a pending reply — marks both the reply and its linked
 * recurring task as inactive.
 */
export async function resolvePendingReply(params: {
  id: number;
}): Promise<{ resolved: boolean }> {
  // Mark the reply as resolved
  const { data, error } = await supabase
    .from("pending_replies")
    .update({ resolved: true, resolved_at: now() })
    .eq("id", params.id)
    .select("id");

  if (error) throw error;

  // Also deactivate the linked recurring task
  await supabase
    .from("recurring_tasks")
    .update({ active: false, updated_at: now() })
    .eq("domain", "relationship")
    .eq("ref_id", params.id);

  return { resolved: (data?.length ?? 0) > 0 };
}

// ---------------------------------------------------------------------------
// Activity log — catch-all for unstructured input
// ---------------------------------------------------------------------------

/**
 * Log an activity that doesn't fit a structured table.
 * This feeds the reasoning job's pattern detection.
 */
export async function logActivity(params: {
  content: string;
  modality?: "text" | "voice" | "photo";
  inferred_domain?: string;
}): Promise<{ log_id: number }> {
  // Check for sleep/wake signals on every unstructured input
  if (params.content && (params.modality === "text" || !params.modality)) {
    await detectSleepSignal(params.content);
  }

  const { data, error } = await supabase
    .from("activity_log")
    .insert({
      content: params.content,
      modality: params.modality ?? "text",
      inferred_domain: params.inferred_domain ?? null,
    })
    .select("id")
    .single();

  if (error) throw error;
  return { log_id: data.id };
}
