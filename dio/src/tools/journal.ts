/**
 * DIO Journal Tools
 *
 * Daily journaling, logging thoughts, and querying past entries.
 */

import { run, all } from "../db/client.js";

export function writeJournal(params: {
  content: string;
  prompt?: string;
  mood?: string;
  photo_ref?: string;
}): { entry_id: number } {
  const result = run(
    `INSERT INTO journal_entries (content, prompt, mood, photo_ref) VALUES (@content, @prompt, @mood, @photo_ref)`,
    {
      content: params.content,
      prompt: params.prompt ?? null,
      mood: params.mood ?? null,
      photo_ref: params.photo_ref ?? null,
    }
  );
  return { entry_id: Number(result.lastInsertRowid) };
}

export function listJournalEntries(params?: { days?: number }): Array<any> {
  const days = params?.days ?? 7;
  const since = new Date(Date.now() - days * 86400000).toISOString().replace("T", " ").slice(0, 19);
  return all(`SELECT * FROM journal_entries WHERE logged_at >= @since ORDER BY logged_at DESC`, { since });
}
