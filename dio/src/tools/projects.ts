/**
 * DIO Projects Tools
 *
 * Project tracking with update logs. Soft status transitions only.
 */

import { run, get, all, now } from "../db/client.js";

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

export function addProject(params: {
  name: string;
  description?: string;
}): { project_id: number } {
  const result = run(
    `INSERT INTO projects (name, description) VALUES (@name, @description)`,
    {
      name: params.name,
      description: params.description ?? null,
    }
  );
  return { project_id: Number(result.lastInsertRowid) };
}

export function listProjects(params?: {
  status?: string;
  include_archived?: boolean;
}): Project[] {
  const conditions: string[] = [];
  const values: Record<string, unknown> = {};

  if (params?.status) {
    conditions.push("status = @status");
    values.status = params.status;
  }
  if (!params?.include_archived) {
    conditions.push("status != 'archived'");
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  return all<Project>(
    `SELECT * FROM projects ${where} ORDER BY status, created_at DESC`,
    values
  );
}

export function updateProject(params: {
  id: number;
  note: string;
  status?: string;
}): { update_id: number } {
  // Log the update
  const result = run(
    `INSERT INTO project_updates (project_id, note) VALUES (@project_id, @note)`,
    { project_id: params.id, note: params.note }
  );

  // Optionally change project status
  if (params.status) {
    const updates: Record<string, unknown> = {
      id: params.id,
      status: params.status,
    };

    let sql = "UPDATE projects SET status = @status";
    if (params.status === "done") {
      sql += ", completed_at = @completed_at";
      updates.completed_at = now();
    }
    sql += " WHERE id = @id";

    run(sql, updates);
  }

  return { update_id: Number(result.lastInsertRowid) };
}

export function getProjectUpdates(params: {
  project_id: number;
  limit?: number;
}): ProjectUpdate[] {
  return all<ProjectUpdate>(
    `SELECT * FROM project_updates
     WHERE project_id = @project_id
     ORDER BY logged_at DESC
     LIMIT @limit`,
    { project_id: params.project_id, limit: params.limit ?? 20 }
  );
}

export function archiveProject(params: { id: number }): { archived: boolean } {
  const result = run(
    `UPDATE projects SET status = 'archived' WHERE id = @id`,
    { id: params.id }
  );
  return { archived: result.changes > 0 };
}
