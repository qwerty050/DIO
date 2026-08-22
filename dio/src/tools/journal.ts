/**
 * DIO Journal Tools
 *
 * Daily journaling, logging thoughts, and querying past entries.
 */

import { supabase } from "../db/client.js";

export async function writeJournal(params: {
  content: string;
  prompt?: string;
  mood?: string;
  photo_ref?: string;
}): Promise<{ entry_id: number }> {
  const { data, error } = await supabase
    .from("journal_entries")
    .insert({
      content: params.content,
      prompt: params.prompt ?? null,
      mood: params.mood ?? null,
      photo_ref: params.photo_ref ?? null,
    })
    .select("id")
    .single();

  if (error) throw error;
  return { entry_id: data.id };
}

export async function listJournalEntries(params?: { days?: number }): Promise<Array<any>> {
  const days = params?.days ?? 7;
  const since = new Date(Date.now() - days * 86400000).toISOString();

  const { data, error } = await supabase
    .from("journal_entries")
    .select("id, content, mood, logged_at")
    .gte("logged_at", since)
    .order("logged_at", { ascending: false })
    .limit(20);

  if (error) throw error;
  return data ?? [];
}
