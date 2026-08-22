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
 * installed OpenClaw skills (google-workspace, todo, diet-tracker, agent-brain)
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
      description: "Add medication with dose and schedule. Creates Tier 3 recurring reminder.",
      parameters: Type.Object({
        name: Type.String({ description: "Medication name" }),
        dose: Type.Optional(Type.String({ description: "Dose, e.g. '500mg'" })),
        schedule_time: Type.String({ description: "HH:MM times, comma-separated" }),
      }),
      execute: medication.addMedication,
    }),

    t({
      name: "dio_med_list",
      description: "List medications and schedules.",
      parameters: Type.Object({
        active_only: Type.Optional(Type.Boolean({ description: "False to include inactive" })),
      }),
      execute: medication.listMedications,
    }),

    t({
      name: "dio_med_log",
      description: "Log medication taken, missed, or snoozed.",
      parameters: Type.Object({
        medication_id: Type.Number({ description: "Medication ID" }),
        status: Type.Union([Type.Literal("taken"), Type.Literal("missed"), Type.Literal("snoozed")]),
        scheduled_for: Type.String({ description: "Scheduled time (ISO 8601)" }),
        taken_at: Type.Optional(Type.String({ description: "Actual time taken (ISO 8601)" })),
      }),
      execute: medication.logMedication,
    }),

    t({
      name: "dio_med_update",
      description: "Update medication details. Cannot lower autonomy tier.",
      parameters: Type.Object({
        id: Type.Number({ description: "Medication ID" }),
        name: Type.Optional(Type.String()),
        dose: Type.Optional(Type.String()),
        schedule_time: Type.Optional(Type.String()),
        active: Type.Optional(Type.Boolean()),
      }),
      execute: medication.updateMedication,
    }),

    t({
      name: "dio_med_deactivate",
      description: "Deactivate a medication and linked reminders.",
      parameters: Type.Object({
        id: Type.Number({ description: "Medication ID" }),
      }),
      execute: medication.deactivateMedication,
    }),

    t({
      name: "dio_med_history",
      description: "Get medication adherence history.",
      parameters: Type.Object({
        medication_id: Type.Optional(Type.Number()),
        days: Type.Optional(Type.Number({ description: "Lookback days (default 7)" })),
      }),
      execute: medication.getMedHistory,
    }),

    // ====================================================================
    // WELLNESS (Workout, Sleep)
    // ====================================================================

    t({
      name: "dio_workout_log",
      description: "Log a workout.",
      parameters: Type.Object({
        type: Type.Optional(Type.String({ description: "e.g. 'running', 'yoga'" })),
        duration_min: Type.Optional(Type.Number()),
        notes: Type.Optional(Type.String()),
      }),
      execute: wellness.logWorkout,
    }),

    t({
      name: "dio_workout_history",
      description: "Get workout history.",
      parameters: Type.Object({
        days: Type.Optional(Type.Number()),
      }),
      execute: wellness.getWorkoutHistory,
    }),

    t({
      name: "dio_sleep_log",
      description: "Log sleep times.",
      parameters: Type.Object({
        sleep_time: Type.Optional(Type.String()),
        wake_time: Type.Optional(Type.String()),
        quality: Type.Optional(Type.String()),
      }),
      execute: wellness.logSleep,
    }),

    t({
      name: "dio_sleep_history",
      description: "Get sleep history.",
      parameters: Type.Object({
        days: Type.Optional(Type.Number()),
      }),
      execute: wellness.getSleepHistory,
    }),

    // ====================================================================
    // JOURNAL
    // ====================================================================

    t({
      name: "dio_journal_write",
      description: "Write a journal entry.",
      parameters: Type.Object({
        content: Type.String(),
        prompt: Type.Optional(Type.String()),
        mood: Type.Optional(Type.String()),
        photo_ref: Type.Optional(Type.String()),
      }),
      execute: journal.writeJournal,
    }),

    t({
      name: "dio_journal_list",
      description: "List recent journal entries.",
      parameters: Type.Object({
        days: Type.Optional(Type.Number()),
      }),
      execute: journal.listJournalEntries,
    }),

    // ====================================================================
    // GOALS
    // ====================================================================

    t({
      name: "dio_goal_add",
      description: "Add a learning goal.",
      parameters: Type.Object({
        topic: Type.String({ description: "Goal/topic name" }),
        category: Type.Optional(Type.String({ description: "e.g. 'DSA', 'system-design'" })),
        notes: Type.Optional(Type.String()),
      }),
      execute: goals.addGoal,
    }),

    t({
      name: "dio_goal_list",
      description: "List goals by category or status.",
      parameters: Type.Object({
        category: Type.Optional(Type.String()),
        status: Type.Optional(Type.String()),
        include_archived: Type.Optional(Type.Boolean()),
      }),
      execute: goals.listGoals,
    }),

    t({
      name: "dio_goal_update",
      description: "Update goal status/notes. Statuses: not_started, in_progress, strong, done, archived.",
      parameters: Type.Object({
        id: Type.Number({ description: "Goal ID" }),
        status: Type.Optional(Type.String()),
        notes: Type.Optional(Type.String()),
        topic: Type.Optional(Type.String()),
      }),
      execute: goals.updateGoal,
    }),

    // ====================================================================
    // PROJECTS
    // ====================================================================

    t({
      name: "dio_project_add",
      description: "Create a project.",
      parameters: Type.Object({
        name: Type.String({ description: "Project name" }),
        description: Type.Optional(Type.String()),
      }),
      execute: projects.addProject,
    }),

    t({
      name: "dio_project_list",
      description: "List projects by status.",
      parameters: Type.Object({
        status: Type.Optional(Type.String()),
        include_archived: Type.Optional(Type.Boolean()),
      }),
      execute: projects.listProjects,
    }),

    t({
      name: "dio_project_update",
      description: "Log a project update and optionally change status.",
      parameters: Type.Object({
        id: Type.Number({ description: "Project ID" }),
        note: Type.String({ description: "Progress note" }),
        status: Type.Optional(Type.String({ description: "planned, in_progress, blocked, done, archived" })),
      }),
      execute: projects.updateProject,
    }),

    t({
      name: "dio_project_updates",
      description: "Get recent update logs for a project.",
      parameters: Type.Object({
        project_id: Type.Number(),
        limit: Type.Optional(Type.Number()),
      }),
      execute: projects.getProjectUpdates,
    }),

    // ====================================================================
    // INVENTORY
    // ====================================================================

    t({
      name: "dio_inventory_add",
      description: "Add inventory item with optional restock interval.",
      parameters: Type.Object({
        name: Type.String({ description: "Item name" }),
        category: Type.Optional(Type.String({ description: "e.g. 'kitchen', 'bathroom'" })),
        quantity: Type.Optional(Type.Number()),
        interval_days: Type.Optional(Type.Number({ description: "Days between restocks" })),
        notes: Type.Optional(Type.String()),
      }),
      execute: inventory.addInventoryItem,
    }),

    t({
      name: "dio_inventory_list",
      description: "List inventory items, filter by category or overdue.",
      parameters: Type.Object({
        category: Type.Optional(Type.String()),
        active_only: Type.Optional(Type.Boolean()),
        overdue_only: Type.Optional(Type.Boolean()),
      }),
      execute: inventory.listInventoryItems,
    }),

    t({
      name: "dio_inventory_update",
      description: "Update inventory item. Set record_action=true to mark restock.",
      parameters: Type.Object({
        id: Type.Number(),
        name: Type.Optional(Type.String()),
        category: Type.Optional(Type.String()),
        quantity: Type.Optional(Type.Number()),
        interval_days: Type.Optional(Type.Number()),
        notes: Type.Optional(Type.String()),
        record_action: Type.Optional(Type.Boolean({ description: "True to update last_action_at" })),
      }),
      execute: inventory.updateInventoryItem,
    }),

    // ====================================================================
    // TRIAGE & PENDING REPLIES
    // ====================================================================

    t({
      name: "dio_pending_reply_add",
      description: "Track a message needing reply. Important ones get nudge reminders.",
      parameters: Type.Object({
        contact_name: Type.String({ description: "Who sent it" }),
        channel: Type.Optional(Type.String({ description: "e.g. 'email', 'whatsapp'" })),
        message_summary: Type.Optional(Type.String({ description: "Brief summary" })),
        importance: Type.Optional(Type.Union([Type.Literal("normal"), Type.Literal("important")])),
      }),
      execute: triage.addPendingReply,
    }),

    t({
      name: "dio_pending_reply_list",
      description: "List unresolved pending replies.",
      parameters: Type.Object({
        importance: Type.Optional(Type.String()),
        include_resolved: Type.Optional(Type.Boolean()),
      }),
      execute: triage.listPendingReplies,
    }),

    t({
      name: "dio_pending_reply_resolve",
      description: "Mark pending reply resolved. Deactivates linked reminder.",
      parameters: Type.Object({
        id: Type.Number({ description: "Pending reply ID" }),
      }),
      execute: triage.resolvePendingReply,
    }),

    t({
      name: "dio_activity_log",
      description: "Log unstructured activity for the reasoning job.",
      parameters: Type.Object({
        content: Type.String({ description: "What happened" }),
        modality: Type.Optional(Type.Union([Type.Literal("text"), Type.Literal("voice"), Type.Literal("photo")])),
        inferred_domain: Type.Optional(Type.String({ description: "Best-guess category" })),
      }),
      execute: triage.logActivity,
    }),

    // ====================================================================
    // RECURRENCE ENGINE
    // ====================================================================

    t({
      name: "dio_recurrence_check",
      description: "Check for recurring tasks currently due. Called by cron every 15min.",
      parameters: Type.Object({}),
      execute: recurrence.checkDueTasks,
    }),

    t({
      name: "dio_recurrence_confirm",
      description: "Record confirmation for a recurring task (confirmed/declined/ignored).",
      parameters: Type.Object({
        recurring_task_id: Type.Number(),
        scheduled_for: Type.String({ description: "Scheduled time (ISO 8601)" }),
        status: Type.Union([Type.Literal("confirmed"), Type.Literal("declined"), Type.Literal("ignored")]),
        notes: Type.Optional(Type.String()),
      }),
      execute: recurrence.recordConfirmation,
    }),

    t({
      name: "dio_recurrence_create",
      description: "Create recurring task. Medication domain forced to Tier 3.",
      parameters: Type.Object({
        domain: Type.String({ description: "medication, inventory, habit, relationship, calendar_prep, misc" }),
        ref_id: Type.Optional(Type.Number({ description: "Reference ID into domain table" })),
        description: Type.String(),
        interval_type: Type.Union([Type.Literal("fixed_time"), Type.Literal("every_n_days"), Type.Literal("conditional")]),
        interval_value: Type.String({ description: "Time(s), days, or condition" }),
        autonomy_tier: Type.Optional(Type.Number({ description: "1=silent, 2=notify, 3=ask (default 2)" })),
      }),
      execute: recurrence.createRecurringTask,
    }),

    // ====================================================================
    // CHECK-IN (consolidated)
    // ====================================================================

    t({
      name: "dio_checkin",
      description: "Manage random check-ins. Actions: due_check (cron), record_sent, record_reply, reschedule.",
      parameters: Type.Object({
        action: Type.Union([
          Type.Literal("due_check"),
          Type.Literal("record_sent"),
          Type.Literal("record_reply"),
          Type.Literal("reschedule"),
        ]),
        taskId: Type.Optional(Type.Number({ description: "Recurring task ID (record_sent, reschedule)" })),
        checkinId: Type.Optional(Type.Number({ description: "Check-in ID (record_reply)" })),
        message: Type.Optional(Type.String({ description: "Message sent (record_sent)" })),
        contextSnapshot: Type.Optional(Type.String({ description: "Context snapshot (record_sent)" })),
        content: Type.Optional(Type.String({ description: "Reply content (record_reply)" })),
        baseMinutes: Type.Optional(Type.Number({ description: "Base interval (reschedule)" })),
        jitterMinutes: Type.Optional(Type.Number({ description: "Jitter range (reschedule)" })),
      }),
      execute: checkin.checkinDispatch,
    }),

    // ====================================================================
    // REASONING (consolidated)
    // ====================================================================

    t({
      name: "dio_reasoning_input",
      description: "Build aggregated data for the weekly reasoning job.",
      parameters: Type.Object({}),
      execute: reasoning.buildReasoningInput,
    }),

    t({
      name: "dio_reasoning_manage",
      description: "Review, approve, or reject reasoning job proposals.",
      parameters: Type.Object({
        action: Type.Union([
          Type.Literal("review"),
          Type.Literal("approve"),
          Type.Literal("reject"),
        ]),
        id: Type.Optional(Type.Number({ description: "Insight ID (approve/reject)" })),
      }),
      execute: recurrence.reasoningManageDispatch,
    }),
  ],
});
