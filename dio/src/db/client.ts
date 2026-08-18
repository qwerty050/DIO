/**
 * DIO Database Client — Supabase
 *
 * Connects to Supabase (PostgreSQL) and exports the client
 * for all tool modules.
 *
 * Configuration via environment variables:
 *   SUPABASE_URL        — Your Supabase project URL
 *   SUPABASE_SECRET_KEY — Your Supabase service role key
 */

import { createClient, SupabaseClient } from "@supabase/supabase-js";

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SECRET_KEY;

if (!SUPABASE_URL || !SUPABASE_KEY) {
  throw new Error(
    "Missing SUPABASE_URL or SUPABASE_SECRET_KEY environment variables. " +
      "Set them in your environment or .env file."
  );
}

// ---------------------------------------------------------------------------
// Singleton connection
// ---------------------------------------------------------------------------

export const supabase: SupabaseClient = createClient(SUPABASE_URL, SUPABASE_KEY);

// ---------------------------------------------------------------------------
// Utility: get current ISO timestamp
// ---------------------------------------------------------------------------

export function now(): string {
  return new Date().toISOString();
}
