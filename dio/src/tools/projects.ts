/**
 * DIO Projects Tools
 *
 * Project tracking with update logs. Soft status transitions only.
 */

import { supabase, now } from "../db/client.js";

export interface Project {
  id: number;
  name: string;
  description: string | null;
  status: string;
  created_at: string;
  completed_at: string | null;
}

export interface ProjectUpdate {
  id: number;
  project_id: number;
  note: string;
  logged_at: string;
}

export async function addProject(params: {
  name: string;
  description?: string;
}): Promise<{ project_id: number }> {
  const { data, error } = await supabase
    .from("projects")
    .insert({
      name: params.name,
      description: params.description ?? null,
    })
    .select("id")
    .single();

  if (error) throw error;
  return { project_id: data.id };
}

export async function listProjects(params?: {
  status?: string;
  include_archived?: boolean;
}): Promise<Project[]> {
  let query = supabase.from("projects").select("*");

  if (params?.status) {
    query = query.eq("status", params.status);
  }
  if (!params?.include_archived) {
    query = query.neq("status", "archived");
  }

  const { data, error } = await query
    .order("status")
    .order("created_at", { ascending: false });

  if (error) throw error;
  return data as Project[];
}

export async function updateProject(params: {
  id: number;
  note: string;
  status?: string;
}): Promise<{ update_id: number }> {
  // Log the update
  const { data, error } = await supabase
    .from("project_updates")
    .insert({ project_id: params.id, note: params.note })
    .select("id")
    .single();

  if (error) throw error;

  // Optionally change project status
  if (params.status) {
    const projectUpdates: Record<string, unknown> = { status: params.status };
    if (params.status === "done") {
      projectUpdates.completed_at = now();
    }

    await supabase.from("projects").update(projectUpdates).eq("id", params.id);
  }

  return { update_id: data.id };
}

export async function getProjectUpdates(params: {
  project_id: number;
  limit?: number;
}): Promise<ProjectUpdate[]> {
  const { data, error } = await supabase
    .from("project_updates")
    .select("*")
    .eq("project_id", params.project_id)
    .order("logged_at", { ascending: false })
    .limit(params.limit ?? 20);

  if (error) throw error;
  return data as ProjectUpdate[];
}

export async function archiveProject(params: { id: number }): Promise<{ archived: boolean }> {
  const { data, error } = await supabase
    .from("projects")
    .update({ status: "archived" })
    .eq("id", params.id)
    .select("id");

  if (error) throw error;
  return { archived: (data?.length ?? 0) > 0 };
}
