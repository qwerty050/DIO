/**
 * DIO Goals Tools
 *
 * Learning/goal tracking with soft status transitions.
 * Never DELETE — always transition status.
 */

import { run, all, now } from "../db/client.js";

export interface Goal {
  id: number;
  category: string | null;
  topic: string;
  status: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export function addGoal(params: {
  category?: string;
  topic: string;
  notes?: string;
}): { goal_id: number } {
  const result = run(
    `INSERT INTO goals (category, topic, notes) VALUES (@category, @topic, @notes)`,
    {
      category: params.category ?? null,
      topic: params.topic,
      notes: params.notes ?? null,
    }
  );
  return { goal_id: Number(result.lastInsertRowid) };
}

export function listGoals(params?: {
  category?: string;
  status?: string;
  include_archived?: boolean;
}): Goal[] {
  const conditions: string[] = [];
  const values: Record<string, unknown> = {};

  if (params?.category) {
    conditions.push("category = @category");
    values.category = params.category;
  }
  if (params?.status) {
    conditions.push("status = @status");
    values.status = params.status;
  }
  if (!params?.include_archived) {
    conditions.push("status != 'archived'");
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  return all<Goal>(
    `SELECT * FROM goals ${where} ORDER BY category, updated_at DESC`,
    values
  );
}

export function updateGoal(params: {
  id: number;
  status?: string;
  notes?: string;
  topic?: string;
}): { updated: boolean } {
  const updates: string[] = ["updated_at = @now"];
  const values: Record<string, unknown> = { id: params.id, now: now() };

  if (params.status) {
    updates.push("status = @status");
    values.status = params.status;
  }
  if (params.notes !== undefined) {
    updates.push("notes = @notes");
    values.notes = params.notes;
  }
  if (params.topic) {
    updates.push("topic = @topic");
    values.topic = params.topic;
  }

  const result = run(
    `UPDATE goals SET ${updates.join(", ")} WHERE id = @id`,
    values
  );
  return { updated: result.changes > 0 };
}

export function archiveGoal(params: { id: number }): { archived: boolean } {
  const result = updateGoal({ id: params.id, status: "archived" });
  return { archived: result.updated };
}
