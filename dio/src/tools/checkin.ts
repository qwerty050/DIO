/**
 * DIO Random Check-Ins
 * 
 * Handles the logic for jittered, proactive check-ins and sleep detection.
 */

import { run, get, all, now } from "../db/client.js";

// ---------------------------------------------------------------------------
// Sleep State & Quiet Hours
// ---------------------------------------------------------------------------

/**
 * Checks if we are currently in quiet hours.
 * Priority: 1) currently_asleep flag, 2) sleep logs learned pattern (mocked to just use static for now as per prompt), 3) static settings.
 */
export function isQuietHours(): boolean {
  // 1. Check override
  const asleep = get<{ value: string }>("SELECT value FROM settings WHERE key = 'currently_asleep'");
  if (asleep?.value === 'true') {
    return true;
  }

  // 3. Static default (ignoring learned window for simplicity since prompt mentions static default)
  const start = get<{ value: string }>("SELECT value FROM settings WHERE key = 'quiet_hours_start'")?.value || "22:00";
  const end = get<{ value: string }>("SELECT value FROM settings WHERE key = 'quiet_hours_end'")?.value || "08:00";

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
export function detectSleepSignal(messageText: string): void {
  const text = messageText.toLowerCase();
  
  const sleepRegex = /\\b(going to sleep|going to bed|night night|goodnight|heading to bed|sleep time)\\b/i;
  const wakeRegex = /\\b(woke up|good morning|i'm up|just woke up)\\b/i;

  if (sleepRegex.test(text)) {
    run("INSERT OR REPLACE INTO settings (key, value) VALUES ('currently_asleep', 'true')");
    run("INSERT OR REPLACE INTO settings (key, value) VALUES ('sleep_state_since', @now)", { now: now() });
  } else if (wakeRegex.test(text)) {
    run("INSERT OR REPLACE INTO settings (key, value) VALUES ('currently_asleep', 'false')");
  }
}

/**
 * Called at the top of every due-check cycle to clear the sleep flag if it's been > 12 hours.
 */
export function clearStaleSleepFlag(): void {
  const asleep = get<{ value: string }>("SELECT value FROM settings WHERE key = 'currently_asleep'");
  if (asleep?.value !== 'true') return;

  const sinceRow = get<{ value: string }>("SELECT value FROM settings WHERE key = 'sleep_state_since'");
  if (!sinceRow) return;

  const since = new Date(sinceRow.value + "Z"); // SQLite datetime('now') is UTC
  const diffMs = new Date().getTime() - since.getTime();
  
  if (diffMs > 12 * 60 * 60 * 1000) {
    run("INSERT OR REPLACE INTO settings (key, value) VALUES ('currently_asleep', 'false')");
  }
}

// ---------------------------------------------------------------------------
// Check-In Context & Lifecycle
// ---------------------------------------------------------------------------

export function getUpcomingContext(): Record<string, any> {
  // We'll return a snapshot of due tasks, pending goals, etc.
  // In a real implementation this would query todos and calendar via integrations.
  // For now, we'll query the DB for recurring tasks due soon and stale goals.
  
  const dueRecurring = all(
    "SELECT id, description, domain FROM recurring_tasks WHERE active = 1 AND next_trigger_at <= datetime('now', '+2 hours') LIMIT 3"
  );

  const staleGoals = all(
    "SELECT id, topic FROM goals WHERE status = 'in_progress' AND updated_at <= datetime('now', '-3 days') LIMIT 3"
  );

  return {
    dueRecurring,
    staleGoals
  };
}

export function getLastCheckinReply(): string | null {
  const checkin = get<{ reply_content: string }>(
    "SELECT reply_content FROM checkins WHERE status = 'replied' ORDER BY reply_received_at DESC LIMIT 1"
  );
  return checkin?.reply_content || null;
}

export function recordCheckinSent(taskId: number, message: string, contextSnapshot: string): void {
  run(
    `INSERT INTO checkins (recurring_task_id, message_sent, context_snapshot, status)
     VALUES (@taskId, @message, @contextSnapshot, 'awaiting_reply')`,
    { taskId, message, contextSnapshot }
  );
}

export function recordCheckinReply(checkinId: number, content: string): void {
  run(
    `UPDATE checkins SET reply_content = @content, reply_received_at = @now, status = 'replied'
     WHERE id = @checkinId`,
    { checkinId, content, now: now() }
  );
}

export function expireStaleCheckins(): void {
  run(
    `UPDATE checkins SET status = 'ignored'
     WHERE status = 'awaiting_reply' AND sent_at <= datetime('now', '-2 hours')`
  );
}

export function computeNextDueAt(baseMinutes: number, jitterMinutes: number): string {
  const jitter = Math.floor(Math.random() * (jitterMinutes * 2 + 1)) - jitterMinutes;
  const totalMinutes = baseMinutes + jitter;
  
  const nextTime = new Date();
  nextTime.setMinutes(nextTime.getMinutes() + totalMinutes);
  
  return nextTime.toISOString().replace("T", " ").slice(0, 19);
}

// ---------------------------------------------------------------------------
// Cron Tool Hook
// ---------------------------------------------------------------------------

/**
 * Expose a tool that the 5-minute cron calls.
 * This checks for due check-ins and returns them for the LLM to process.
 */
export function checkinCronCheck(): any {
  expireStaleCheckins();
  clearStaleSleepFlag();

  if (isQuietHours()) {
    return { status: "quiet_hours", checkins: [] };
  }

  const dueCheckins = all(
    "SELECT * FROM recurring_tasks WHERE domain = 'checkin' AND active = 1 AND (next_due_at IS NULL OR next_due_at <= @now)",
    { now: now() }
  );

  return {
    status: "ok",
    due_checkins: dueCheckins,
    upcoming_context: getUpcomingContext(),
    last_reply: getLastCheckinReply()
  };
}

/**
 * Tool wrappers for the LLM
 */
export function recordCheckinSentTool(params: { taskId: number, message: string, contextSnapshot: string }): { status: string } {
  recordCheckinSent(params.taskId, params.message, params.contextSnapshot);
  return { status: "recorded" };
}

export function recordCheckinReplyTool(params: { checkinId: number, content: string }): { status: string } {
  recordCheckinReply(params.checkinId, params.content);
  return { status: "recorded" };
}

export function rescheduleCheckinTool(params: { taskId: number, baseMinutes: number, jitterMinutes: number }): { next_due_at: string } {
  const nextTime = computeNextDueAt(params.baseMinutes, params.jitterMinutes);
  run("UPDATE recurring_tasks SET next_due_at = @nextTime WHERE id = @taskId", { nextTime, taskId: params.taskId });
  return { next_due_at: nextTime };
}
