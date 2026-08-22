/**
 * DIO Random Check-Ins
 * 
 * Handles the logic for jittered, proactive check-ins and sleep detection.
 */

import { supabase, now } from "../db/client.js";

// ---------------------------------------------------------------------------
// Sleep State & Quiet Hours
// ---------------------------------------------------------------------------

/**
 * Checks if we are currently in quiet hours.
 * Priority: 1) currently_asleep flag, 2) static settings.
 */
export async function isQuietHours(): Promise<boolean> {
  // 1. Check override
  const { data: asleep } = await supabase
    .from("settings")
    .select("value")
    .eq("key", "currently_asleep")
    .maybeSingle();

  if (asleep?.value === "true") {
    return true;
  }

  // 2. Static default
  const { data: startRow } = await supabase
    .from("settings")
    .select("value")
    .eq("key", "quiet_hours_start")
    .maybeSingle();

  const { data: endRow } = await supabase
    .from("settings")
    .select("value")
    .eq("key", "quiet_hours_end")
    .maybeSingle();

  const start = startRow?.value || "22:00";
  const end = endRow?.value || "08:00";

  const currentTime = new Date();
  const currentHourMinute = currentTime.toTimeString().slice(0, 5);

  if (start > end) {
    // Overnight window (e.g., 22:00 to 08:00)
    return currentHourMinute >= start || currentHourMinute <= end;
  } else {
    // Daytime window (e.g., 14:00 to 16:00)
    return currentHourMinute >= start && currentHourMinute <= end;
  }
}

/**
 * Lightweight classification called on every inbound message.
 * Sets currently_asleep if the user indicates going to bed.
 * Clears it if the user indicates waking up.
 */
export async function detectSleepSignal(messageText: string): Promise<void> {
  const text = messageText.toLowerCase();
  
  const sleepRegex = /\b(going to sleep|going to bed|night night|goodnight|heading to bed|sleep time)\b/i;
  const wakeRegex = /\b(woke up|good morning|i'm up|just woke up)\b/i;

  if (sleepRegex.test(text)) {
    await supabase
      .from("settings")
      .upsert({ key: "currently_asleep", value: "true" }, { onConflict: "key" });
    await supabase
      .from("settings")
      .upsert({ key: "sleep_state_since", value: now() }, { onConflict: "key" });
  } else if (wakeRegex.test(text)) {
    await supabase
      .from("settings")
      .upsert({ key: "currently_asleep", value: "false" }, { onConflict: "key" });
  }
}

/**
 * Called at the top of every due-check cycle to clear the sleep flag if it's been > 12 hours.
 */
export async function clearStaleSleepFlag(): Promise<void> {
  const { data: asleep } = await supabase
    .from("settings")
    .select("value")
    .eq("key", "currently_asleep")
    .maybeSingle();

  if (asleep?.value !== "true") return;

  const { data: sinceRow } = await supabase
    .from("settings")
    .select("value")
    .eq("key", "sleep_state_since")
    .maybeSingle();

  if (!sinceRow) return;

  const since = new Date(sinceRow.value);
  const diffMs = new Date().getTime() - since.getTime();
  
  if (diffMs > 12 * 60 * 60 * 1000) {
    await supabase
      .from("settings")
      .upsert({ key: "currently_asleep", value: "false" }, { onConflict: "key" });
  }
}

// ---------------------------------------------------------------------------
// Check-In Context & Lifecycle
// ---------------------------------------------------------------------------

export async function getUpcomingContext(): Promise<Record<string, any>> {
  const twoHoursFromNow = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
  const threeDaysAgo = new Date(Date.now() - 3 * 86400000).toISOString();

  const { data: dueRecurring } = await supabase
    .from("recurring_tasks")
    .select("id, description, domain")
    .eq("active", true)
    .lte("next_trigger_at", twoHoursFromNow)
    .limit(3);

  const { data: staleGoals } = await supabase
    .from("goals")
    .select("id, topic")
    .eq("status", "in_progress")
    .lte("updated_at", threeDaysAgo)
    .limit(3);

  return {
    dueRecurring: dueRecurring ?? [],
    staleGoals: staleGoals ?? [],
  };
}

export async function getLastCheckinReply(): Promise<string | null> {
  const { data: checkin } = await supabase
    .from("checkins")
    .select("reply_content")
    .eq("status", "replied")
    .order("reply_received_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  return checkin?.reply_content || null;
}

export async function recordCheckinSent(taskId: number, message: string, contextSnapshot: string): Promise<void> {
  await supabase.from("checkins").insert({
    recurring_task_id: taskId,
    message_sent: message,
    context_snapshot: contextSnapshot,
    status: "awaiting_reply",
  });
}

export async function recordCheckinReply(checkinId: number, content: string): Promise<void> {
  await supabase
    .from("checkins")
    .update({
      reply_content: content,
      reply_received_at: now(),
      status: "replied",
    })
    .eq("id", checkinId);
}

export async function expireStaleCheckins(): Promise<void> {
  const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();

  await supabase
    .from("checkins")
    .update({ status: "ignored" })
    .eq("status", "awaiting_reply")
    .lte("sent_at", twoHoursAgo);
}

export function computeNextDueAt(baseMinutes: number, jitterMinutes: number): string {
  const jitter = Math.floor(Math.random() * (jitterMinutes * 2 + 1)) - jitterMinutes;
  const totalMinutes = baseMinutes + jitter;
  
  const nextTime = new Date();
  nextTime.setMinutes(nextTime.getMinutes() + totalMinutes);
  
  return nextTime.toISOString();
}

// ---------------------------------------------------------------------------
// Cron Tool Hook
// ---------------------------------------------------------------------------

/**
 * Expose a tool that the 5-minute cron calls.
 * This checks for due check-ins and returns them for the LLM to process.
 */
export async function checkinCronCheck(): Promise<any> {
  await expireStaleCheckins();
  await clearStaleSleepFlag();

  if (await isQuietHours()) {
    return { status: "quiet_hours", checkins: [] };
  }

  const { data: dueCheckins } = await supabase
    .from("recurring_tasks")
    .select("id, domain, description, interval_value, autonomy_tier")
    .eq("domain", "checkin")
    .eq("active", true)
    .or(`next_due_at.is.null,next_due_at.lte.${now()}`);

  return {
    status: "ok",
    due_checkins: dueCheckins ?? [],
    upcoming_context: await getUpcomingContext(),
    last_reply: await getLastCheckinReply(),
  };
}

// ---------------------------------------------------------------------------
// Consolidated Tool — single entry point for all check-in operations
// ---------------------------------------------------------------------------

export async function checkinDispatch(params: {
  action: "due_check" | "record_sent" | "record_reply" | "reschedule";
  taskId?: number;
  checkinId?: number;
  message?: string;
  contextSnapshot?: string;
  content?: string;
  baseMinutes?: number;
  jitterMinutes?: number;
}): Promise<any> {
  switch (params.action) {
    case "due_check":
      return checkinCronCheck();
    case "record_sent":
      await recordCheckinSent(params.taskId!, params.message!, params.contextSnapshot!);
      return { status: "recorded" };
    case "record_reply":
      await recordCheckinReply(params.checkinId!, params.content!);
      return { status: "recorded" };
    case "reschedule": {
      const nextTime = computeNextDueAt(params.baseMinutes!, params.jitterMinutes!);
      await supabase
        .from("recurring_tasks")
        .update({ next_due_at: nextTime })
        .eq("id", params.taskId!);
      return { next_due_at: nextTime };
    }
  }
}
