/**
 * DIO Goals Tools
 *
 * Learning/goal tracking with soft status transitions.
 * Never DELETE — always transition status.
 */

import { supabase, now } from "../db/client.js";

export interface Goal {
  id: number;
  category: string | null;
  topic: string;
  status: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export async function addGoal(params: {
  category?: string;
  topic: string;
  notes?: string;
}): Promise<{ goal_id: number }> {
  const { data, error } = await supabase
    .from("goals")
    .insert({
      category: params.category ?? null,
      topic: params.topic,
      notes: params.notes ?? null,
    })
    .select("id")
    .single();

  if (error) throw error;
  return { goal_id: data.id };
}

export async function listGoals(params?: {
  category?: string;
  status?: string;
  include_archived?: boolean;
}): Promise<Goal[]> {
  let query = supabase.from("goals").select("*");

  if (params?.category) {
    query = query.eq("category", params.category);
  }
  if (params?.status) {
    query = query.eq("status", params.status);
  }
  if (!params?.include_archived) {
    query = query.neq("status", "archived");
  }

  const { data, error } = await query
    .order("category")
    .order("updated_at", { ascending: false });

  if (error) throw error;
  return data as Goal[];
}

export async function updateGoal(params: {
  id: number;
  status?: string;
  notes?: string;
  topic?: string;
}): Promise<{ updated: boolean }> {
  const updates: Record<string, unknown> = { updated_at: now() };

  if (params.status) {
    updates.status = params.status;
  }
  if (params.notes !== undefined) {
    updates.notes = params.notes;
  }
  if (params.topic) {
    updates.topic = params.topic;
  }

  const { data, error } = await supabase
    .from("goals")
    .update(updates)
    .eq("id", params.id)
    .select("id");

  if (error) throw error;
  return { updated: (data?.length ?? 0) > 0 };
}

export async function archiveGoal(params: { id: number }): Promise<{ archived: boolean }> {
  const result = await updateGoal({ id: params.id, status: "archived" });
  return { archived: result.updated };
}
