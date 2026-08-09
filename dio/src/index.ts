/**
 * DIO Tools — OpenClaw Plugin Entry Point
 *
 * Registers DIO-specific domain tools with the OpenClaw gateway via
 * the defineToolPlugin API. Each tool maps to a function in the
 * domain-specific modules under src/tools/.
 *
 * Tools are thin: parse args → hit DB/API → return structured results.
 * Judgment/classification logic lives in the SKILL.md files.
 *
 * NOTE: Calendar, Todos, Nutrition, and Working Memory are provided by
 * installed OpenClaw skills (google-calendar, todo, diet-tracker, agent-brain)
 * and are NOT registered here.
 */

// @ts-ignore
import { defineToolPlugin as openclawDefineToolPlugin } from "openclaw/plugin-sdk/tool-plugin";
import { Type } from "@sinclair/typebox";

const defineToolPlugin = openclawDefineToolPlugin || ((config: any) => config);

// Domain tool imports — only DIO-custom tools, not those provided by installed skills
import * as medication from "./tools/medication.js";
import * as goals from "./tools/goals.js";
import * as projects from "./tools/projects.js";
import * as inventory from "./tools/inventory.js";
import * as triage from "./tools/triage.js";
import * as reasoning from "./tools/reasoning.js";
import * as recurrence from "./tools/recurrence.js";
import * as checkin from "./tools/checkin.js";
import * as wellness from "./tools/wellness.js";
import * as journal from "./tools/journal.js";

// ---------------------------------------------------------------------------
// Helper: wrap sync function as tool executor
// ---------------------------------------------------------------------------

function syncExecutor<T>(fn: (params: any) => T) {
  return async (params: any) => fn(params);
}

function asyncExecutor<T>(fn: (params: any) => Promise<T>) {
  return async (params: any) => fn(params);
}

// ---------------------------------------------------------------------------
// Plugin definition
// ---------------------------------------------------------------------------

export default defineToolPlugin({
  id: "dio-tools",
  name: "DIO Tools",
  description: "Executive-function assistant tools for DIO (Ducks In Order)",
  configSchema: Type.Object({}),

  tools: (t: any) => [
    // ====================================================================
    // MEDICATION
    // ====================================================================

    t({
      name: "dio_med_add",
      description: "Add a new medication with dose and schedule. Automatically creates a recurring reminder (always Tier 3 — cannot be lowered).",
      parameters: Type.Object({
        name: Type.String({ description: "Medication name" }),
        dose: Type.Optional(Type.String({ description: "Dose (e.g., '500mg')" })),
        schedule_time: Type.String({ description: "Scheduled times as HH:MM, comma-separated (e.g., '08:00,20:00')" }),
      }),
      execute: syncExecutor(medication.addMedication),
    }),

    t({
      name: "dio_med_list",
      description: "List active medications and their schedules.",
      parameters: Type.Object({
        active_only: Type.Optional(Type.Boolean({ description: "If false, include inactive medications" })),
      }),
      execute: syncExecutor(medication.listMedications),
    }),

    t({
      name: "dio_med_log",
      description: "Log a medication event — taken, missed, or snoozed.",
      parameters: Type.Object({
        medication_id: Type.Number({ description: "ID of the medication" }),
        status: Type.Union([Type.Literal("taken"), Type.Literal("missed"), Type.Literal("snoozed")]),
        scheduled_for: Type.String({ description: "When the dose was scheduled (ISO 8601)" }),
        taken_at: Type.Optional(Type.String({ description: "Actual time taken (ISO 8601)" })),
      }),
      execute: syncExecutor(medication.logMedication),
    }),

    t({
      name: "dio_med_update",
      description: "Update medication details. Cannot lower autonomy tier — medication reminders are always Tier 3.",
      parameters: Type.Object({
        id: Type.Number({ description: "Medication ID" }),
        name: Type.Optional(Type.String()),
        dose: Type.Optional(Type.String()),
        schedule_time: Type.Optional(Type.String()),
        active: Type.Optional(Type.Boolean()),
      }),
      execute: syncExecutor(medication.updateMedication),
    }),

    t({
      name: "dio_med_deactivate",
      description: "Deactivate a medication (soft delete). Also deactivates linked reminders.",
      parameters: Type.Object({
        id: Type.Number({ description: "Medication ID" }),
      }),
      execute: syncExecutor(medication.deactivateMedication),
    }),

    t({
      name: "dio_med_history",
      description: "Get medication adherence history.",
      parameters: Type.Object({
        medication_id: Type.Optional(Type.Number()),
        days: Type.Optional(Type.Number({ description: "Number of days to look back (default 7)" })),
      }),
      execute: syncExecutor(medication.getMedHistory),
    }),

    // ====================================================================
    // WELLNESS (Workout, Sleep)
    // Nutrition → installed skill: diet-tracker
    // Mindfulness → installed skill: habit-flow-skill (or similar)
    // ====================================================================

    t({
      name: "dio_workout_log",
      description: "Log a workout.",
      parameters: Type.Object({
        type: Type.Optional(Type.String({ description: "e.g., 'running', 'yoga'" })),
        duration_min: Type.Optional(Type.Number()),
        notes: Type.Optional(Type.String()),
      }),
      execute: syncExecutor(wellness.logWorkout),
    }),

    t({
      name: "dio_workout_history",
      description: "Get workout history.",
      parameters: Type.Object({
        days: Type.Optional(Type.Number()),
      }),
      execute: syncExecutor(wellness.getWorkoutHistory),
    }),

    t({
      name: "dio_sleep_log",
      description: "Log sleep times.",
      parameters: Type.Object({
        sleep_time: Type.Optional(Type.String()),
        wake_time: Type.Optional(Type.String()),
        quality: Type.Optional(Type.String()),
      }),
      execute: syncExecutor(wellness.logSleep),
    }),

    t({
      name: "dio_sleep_history",
      description: "Get sleep history.",
      parameters: Type.Object({
        days: Type.Optional(Type.Number()),
      }),
      execute: syncExecutor(wellness.getSleepHistory),
    }),

    // ====================================================================
    // JOURNAL
    // ====================================================================

    t({
      name: "dio_journal_write",
      description: "Write a new journal entry.",
      parameters: Type.Object({
        content: Type.String(),
        prompt: Type.Optional(Type.String()),
        mood: Type.Optional(Type.String()),
        photo_ref: Type.Optional(Type.String()),
      }),
      execute: syncExecutor(journal.writeJournal),
    }),

    t({
      name: "dio_journal_list",
      description: "List recent journal entries.",
      parameters: Type.Object({
        days: Type.Optional(Type.Number()),
      }),
      execute: syncExecutor(journal.listJournalEntries),
    }),

    // ====================================================================
    // GOALS
    // ====================================================================

    t({
      name: "dio_goal_add",
      description: "Add a learning goal (e.g., DSA topic, language skill).",
      parameters: Type.Object({
        topic: Type.String({ description: "The goal/topic name" }),
        category: Type.Optional(Type.String({ description: "Category (e.g., 'DSA', 'system-design')" })),
        notes: Type.Optional(Type.String()),
      }),
      execute: syncExecutor(goals.addGoal),
    }),

    t({
      name: "dio_goal_list",
      description: "List learning goals, optionally filtered by category or status.",
      parameters: Type.Object({
        category: Type.Optional(Type.String()),
        status: Type.Optional(Type.String()),
        include_archived: Type.Optional(Type.Boolean()),
      }),
      execute: syncExecutor(goals.listGoals),
    }),

    t({
      name: "dio_goal_update",
      description: "Update a goal's status or notes. Valid statuses: not_started, in_progress, strong, done, archived.",
      parameters: Type.Object({
        id: Type.Number({ description: "Goal ID" }),
        status: Type.Optional(Type.String()),
        notes: Type.Optional(Type.String()),
        topic: Type.Optional(Type.String()),
      }),
      execute: syncExecutor(goals.updateGoal),
    }),

    // ====================================================================
    // PROJECTS
    // ====================================================================

    t({
      name: "dio_project_add",
      description: "Create a new project.",
      parameters: Type.Object({
        name: Type.String({ description: "Project name" }),
        description: Type.Optional(Type.String()),
      }),
      execute: syncExecutor(projects.addProject),
    }),

    t({
      name: "dio_project_list",
      description: "List projects, optionally filtered by status.",
      parameters: Type.Object({
        status: Type.Optional(Type.String()),
        include_archived: Type.Optional(Type.Boolean()),
      }),
      execute: syncExecutor(projects.listProjects),
    }),

    t({
      name: "dio_project_update",
      description: "Log an update to a project and optionally change its status.",
      parameters: Type.Object({
        id: Type.Number({ description: "Project ID" }),
        note: Type.String({ description: "What happened / progress note" }),
        status: Type.Optional(Type.String({ description: "New status: planned, in_progress, blocked, done, archived" })),
      }),
      execute: syncExecutor(projects.updateProject),
    }),

    t({
      name: "dio_project_updates",
      description: "Get recent update logs for a project.",
      parameters: Type.Object({
        project_id: Type.Number(),
        limit: Type.Optional(Type.Number()),
      }),
      execute: syncExecutor(projects.getProjectUpdates),
    }),

    // ====================================================================
    // INVENTORY
    // ====================================================================

    t({
      name: "dio_inventory_add",
      description: "Add an inventory item. Optionally set a restock interval for recurring reminders.",
      parameters: Type.Object({
        name: Type.String({ description: "Item name" }),
        category: Type.Optional(Type.String({ description: "Category (e.g., 'kitchen', 'bathroom')" })),
        quantity: Type.Optional(Type.Number()),
        interval_days: Type.Optional(Type.Number({ description: "Days between restocks/replacements" })),
        notes: Type.Optional(Type.String()),
      }),
      execute: syncExecutor(inventory.addInventoryItem),
    }),

    t({
      name: "dio_inventory_list",
      description: "List inventory items, optionally filtered by category or overdue status.",
      parameters: Type.Object({
        category: Type.Optional(Type.String()),
        active_only: Type.Optional(Type.Boolean()),
        overdue_only: Type.Optional(Type.Boolean()),
      }),
      execute: syncExecutor(inventory.listInventoryItems),
    }),

    t({
      name: "dio_inventory_update",
      description: "Update an inventory item's details. Set record_action=true to mark a restock/action.",
      parameters: Type.Object({
        id: Type.Number(),
        name: Type.Optional(Type.String()),
        category: Type.Optional(Type.String()),
        quantity: Type.Optional(Type.Number()),
        interval_days: Type.Optional(Type.Number()),
        notes: Type.Optional(Type.String()),
        record_action: Type.Optional(Type.Boolean({ description: "Set true to update last_action_at to now" })),
      }),
      execute: syncExecutor(inventory.updateInventoryItem),
    }),

    // ====================================================================
    // TODOS → Provided by installed skill: todo (openclaw/skills)
    // CALENDAR → Provided by installed skill: google-calendar
    // ====================================================================

    // ====================================================================
    // TRIAGE & PENDING REPLIES
    // ====================================================================

    t({
      name: "dio_pending_reply_add",
      description: "Track a message that needs a reply. Important replies automatically get nudge reminders.",
      parameters: Type.Object({
        contact_name: Type.String({ description: "Who sent the message" }),
        channel: Type.Optional(Type.String({ description: "Where it came from (e.g., 'email', 'whatsapp')" })),
        message_summary: Type.Optional(Type.String({ description: "Brief summary of the message" })),
        importance: Type.Optional(Type.Union([Type.Literal("normal"), Type.Literal("important")])),
      }),
      execute: syncExecutor(triage.addPendingReply),
    }),

    t({
      name: "dio_pending_reply_list",
      description: "List unresolved pending replies.",
      parameters: Type.Object({
        importance: Type.Optional(Type.String()),
        include_resolved: Type.Optional(Type.Boolean()),
      }),
      execute: syncExecutor(triage.listPendingReplies),
    }),

    t({
      name: "dio_pending_reply_resolve",
      description: "Mark a pending reply as resolved. Also deactivates linked reminder.",
      parameters: Type.Object({
        id: Type.Number({ description: "Pending reply ID" }),
      }),
      execute: syncExecutor(triage.resolvePendingReply),
    }),

    t({
      name: "dio_activity_log",
      description: "Log unstructured activity that doesn't fit a specific tracker. Feeds the weekly reasoning job.",
      parameters: Type.Object({
        content: Type.String({ description: "What happened / what the user said" }),
        modality: Type.Optional(Type.Union([Type.Literal("text"), Type.Literal("voice"), Type.Literal("photo")])),
        inferred_domain: Type.Optional(Type.String({ description: "Best-guess domain category" })),
      }),
      execute: syncExecutor(triage.logActivity),
    }),

    // ====================================================================
    // RECURRENCE ENGINE
    // ====================================================================

    t({
      name: "dio_recurrence_check",
      description: "Check for recurring tasks that are currently due. Called by cron job every 15 minutes.",
      parameters: Type.Object({}),
      execute: syncExecutor(recurrence.checkDueTasks),
    }),

    t({
      name: "dio_checkin_due_check",
      description: "Check if the random check-in task is due. Called by cron job every 5 minutes.",
      parameters: Type.Object({}),
      execute: syncExecutor(checkin.checkinCronCheck),
    }),

    t({
      name: "dio_checkin_record_sent",
      description: "Record that a random check-in was sent to the user.",
      parameters: Type.Object({
        taskId: Type.Number(),
        message: Type.String(),
        contextSnapshot: Type.String()
      }),
      execute: syncExecutor(checkin.recordCheckinSentTool),
    }),

    t({
      name: "dio_checkin_record_reply",
      description: "Record a reply to a random check-in.",
      parameters: Type.Object({
        checkinId: Type.Number(),
        content: Type.String()
      }),
      execute: syncExecutor(checkin.recordCheckinReplyTool),
    }),

    t({
      name: "dio_checkin_reschedule",
      description: "Compute the next due time for a random check-in and update the task.",
      parameters: Type.Object({
        taskId: Type.Number(),
        baseMinutes: Type.Number(),
        jitterMinutes: Type.Number()
      }),
      execute: syncExecutor(checkin.rescheduleCheckinTool),
    }),

    t({
      name: "dio_recurrence_confirm",
      description: "Record a confirmation response for a recurring task (confirmed, declined, or ignored).",
      parameters: Type.Object({
        recurring_task_id: Type.Number(),
        scheduled_for: Type.String({ description: "When the task was scheduled (ISO 8601)" }),
        status: Type.Union([Type.Literal("confirmed"), Type.Literal("declined"), Type.Literal("ignored")]),
        notes: Type.Optional(Type.String()),
      }),
      execute: syncExecutor(recurrence.recordConfirmation),
    }),

    t({
      name: "dio_recurrence_create",
      description: "Create a new recurring task. Medication domain tasks are always forced to Tier 3.",
      parameters: Type.Object({
        domain: Type.String({ description: "Domain: medication, inventory, habit, relationship, calendar_prep, misc" }),
        ref_id: Type.Optional(Type.Number({ description: "Optional reference ID into the domain table" })),
        description: Type.String(),
        interval_type: Type.Union([Type.Literal("fixed_time"), Type.Literal("every_n_days"), Type.Literal("conditional")]),
        interval_value: Type.String({ description: "Time(s) for fixed_time, days for every_n_days, or condition description" }),
        autonomy_tier: Type.Optional(Type.Number({ description: "1=silent, 2=notify, 3=ask first (default 2)" })),
      }),
      execute: syncExecutor(recurrence.createRecurringTask),
    }),

    // ====================================================================
    // REASONING JOB
    // ====================================================================

    t({
      name: "dio_reasoning_input",
      description: "Build the aggregated input data for the weekly reasoning job. Returns summarized numbers/themes, not raw data.",
      parameters: Type.Object({}),
      execute: syncExecutor(reasoning.buildReasoningInput),
    }),

    t({
      name: "dio_reasoning_review",
      description: "List pending proposed insights from the reasoning job for user review.",
      parameters: Type.Object({}),
      execute: syncExecutor(recurrence.listPendingInsights),
    }),

    t({
      name: "dio_reasoning_approve",
      description: "Approve a pending reasoning job proposal.",
      parameters: Type.Object({
        id: Type.Number({ description: "Insight ID" }),
      }),
      execute: syncExecutor(recurrence.approveInsight),
    }),

    t({
      name: "dio_reasoning_reject",
      description: "Reject a pending reasoning job proposal.",
      parameters: Type.Object({
        id: Type.Number({ description: "Insight ID" }),
      }),
      execute: syncExecutor(recurrence.rejectInsight),
    }),
  ],
});
