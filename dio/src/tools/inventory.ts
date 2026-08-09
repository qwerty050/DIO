/**
 * DIO Inventory Tools
 *
 * Track household items, consumables, and recurring replacement/restock reminders.
 * Recurrence goes through the generic recurring_tasks engine.
 */

import { run, all, now } from "../db/client.js";
import { createRecurringTask } from "./recurrence.js";

export interface InventoryItem {
  id: number;
  name: string;
  category: string | null;
  quantity: number | null;
  last_action_at: string | null;
  interval_days: number | null;
  notes: string | null;
  active: number;
  created_at: string;
}

export function addInventoryItem(params: {
  name: string;
  category?: string;
  quantity?: number;
  interval_days?: number;
  notes?: string;
}): { item_id: number; recurring_task_id?: number } {
  const result = run(
    `INSERT INTO inventory_items (name, category, quantity, interval_days, notes, last_action_at)
     VALUES (@name, @category, @quantity, @interval_days, @notes, @now)`,
    {
      name: params.name,
      category: params.category ?? null,
      quantity: params.quantity ?? null,
      interval_days: params.interval_days ?? null,
      notes: params.notes ?? null,
      now: now(),
    }
  );

  const itemId = Number(result.lastInsertRowid);
  let recurringTaskId: number | undefined;

  // If interval_days is set, create a recurring task for restock reminders
  if (params.interval_days && params.interval_days > 0) {
    const taskResult = createRecurringTask({
      domain: "inventory",
      ref_id: itemId,
      description: `Restock/replace: ${params.name}`,
      interval_type: "every_n_days",
      interval_value: String(params.interval_days),
    });
    recurringTaskId = taskResult.task_id;
  }

  return { item_id: itemId, recurring_task_id: recurringTaskId };
}

export function listInventoryItems(params?: {
  category?: string;
  active_only?: boolean;
  overdue_only?: boolean;
}): InventoryItem[] {
  const conditions: string[] = [];
  const values: Record<string, unknown> = {};

  if (params?.active_only !== false) {
    conditions.push("active = 1");
  }
  if (params?.category) {
    conditions.push("category = @category");
    values.category = params.category;
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  let items = all<InventoryItem>(
    `SELECT * FROM inventory_items ${where} ORDER BY category, name`,
    values
  );

  if (params?.overdue_only) {
    const nowMs = Date.now();
    items = items.filter((item) => {
      if (!item.interval_days || !item.last_action_at) return false;
      const lastAction = new Date(item.last_action_at.replace(" ", "T") + "Z").getTime();
      const daysSince = (nowMs - lastAction) / 86400000;
      return daysSince >= item.interval_days;
    });
  }

  return items;
}

export function updateInventoryItem(params: {
  id: number;
  name?: string;
  category?: string;
  quantity?: number;
  interval_days?: number;
  notes?: string;
  record_action?: boolean;
}): { updated: boolean } {
  const updates: string[] = [];
  const values: Record<string, unknown> = { id: params.id };

  if (params.name !== undefined) {
    updates.push("name = @name");
    values.name = params.name;
  }
  if (params.category !== undefined) {
    updates.push("category = @category");
    values.category = params.category;
  }
  if (params.quantity !== undefined) {
    updates.push("quantity = @quantity");
    values.quantity = params.quantity;
  }
  if (params.interval_days !== undefined) {
    updates.push("interval_days = @interval_days");
    values.interval_days = params.interval_days;
  }
  if (params.notes !== undefined) {
    updates.push("notes = @notes");
    values.notes = params.notes;
  }
  if (params.record_action) {
    updates.push("last_action_at = @now");
    values.now = now();
  }

  if (updates.length === 0) return { updated: false };

  const result = run(
    `UPDATE inventory_items SET ${updates.join(", ")} WHERE id = @id`,
    values
  );
  return { updated: result.changes > 0 };
}

export function deactivateInventoryItem(params: { id: number }): { deactivated: boolean } {
  const result = run(
    `UPDATE inventory_items SET active = 0 WHERE id = @id`,
    { id: params.id }
  );
  // Also deactivate linked recurring tasks
  run(
    `UPDATE recurring_tasks SET active = 0, updated_at = @now
     WHERE domain = 'inventory' AND ref_id = @ref_id`,
    { ref_id: params.id, now: now() }
  );
  return { deactivated: result.changes > 0 };
}
