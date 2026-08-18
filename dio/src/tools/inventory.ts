/**
 * DIO Inventory Tools
 *
 * Track household items, consumables, and recurring replacement/restock reminders.
 * Recurrence goes through the generic recurring_tasks engine.
 */

import { supabase, now } from "../db/client.js";
import { createRecurringTask } from "./recurrence.js";

export interface InventoryItem {
  id: number;
  name: string;
  category: string | null;
  quantity: number | null;
  last_action_at: string | null;
  interval_days: number | null;
  notes: string | null;
  active: boolean;
  created_at: string;
}

export async function addInventoryItem(params: {
  name: string;
  category?: string;
  quantity?: number;
  interval_days?: number;
  notes?: string;
}): Promise<{ item_id: number; recurring_task_id?: number }> {
  const { data, error } = await supabase
    .from("inventory_items")
    .insert({
      name: params.name,
      category: params.category ?? null,
      quantity: params.quantity ?? null,
      interval_days: params.interval_days ?? null,
      notes: params.notes ?? null,
      last_action_at: now(),
    })
    .select("id")
    .single();

  if (error) throw error;

  const itemId = data.id;
  let recurringTaskId: number | undefined;

  // If interval_days is set, create a recurring task for restock reminders
  if (params.interval_days && params.interval_days > 0) {
    const taskResult = await createRecurringTask({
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

export async function listInventoryItems(params?: {
  category?: string;
  active_only?: boolean;
  overdue_only?: boolean;
}): Promise<InventoryItem[]> {
  let query = supabase.from("inventory_items").select("*");

  if (params?.active_only !== false) {
    query = query.eq("active", true);
  }
  if (params?.category) {
    query = query.eq("category", params.category);
  }

  const { data, error } = await query.order("category").order("name");
  if (error) throw error;

  let items = data as InventoryItem[];

  if (params?.overdue_only) {
    const nowMs = Date.now();
    items = items.filter((item) => {
      if (!item.interval_days || !item.last_action_at) return false;
      const lastAction = new Date(item.last_action_at).getTime();
      const daysSince = (nowMs - lastAction) / 86400000;
      return daysSince >= item.interval_days;
    });
  }

  return items;
}

export async function updateInventoryItem(params: {
  id: number;
  name?: string;
  category?: string;
  quantity?: number;
  interval_days?: number;
  notes?: string;
  record_action?: boolean;
}): Promise<{ updated: boolean }> {
  const updates: Record<string, unknown> = {};

  if (params.name !== undefined) updates.name = params.name;
  if (params.category !== undefined) updates.category = params.category;
  if (params.quantity !== undefined) updates.quantity = params.quantity;
  if (params.interval_days !== undefined) updates.interval_days = params.interval_days;
  if (params.notes !== undefined) updates.notes = params.notes;
  if (params.record_action) updates.last_action_at = now();

  if (Object.keys(updates).length === 0) return { updated: false };

  const { data, error } = await supabase
    .from("inventory_items")
    .update(updates)
    .eq("id", params.id)
    .select("id");

  if (error) throw error;
  return { updated: (data?.length ?? 0) > 0 };
}

export async function deactivateInventoryItem(params: { id: number }): Promise<{ deactivated: boolean }> {
  const { data, error } = await supabase
    .from("inventory_items")
    .update({ active: false })
    .eq("id", params.id)
    .select("id");

  if (error) throw error;

  // Also deactivate linked recurring tasks
  await supabase
    .from("recurring_tasks")
    .update({ active: false, updated_at: now() })
    .eq("domain", "inventory")
    .eq("ref_id", params.id);

  return { deactivated: (data?.length ?? 0) > 0 };
}
