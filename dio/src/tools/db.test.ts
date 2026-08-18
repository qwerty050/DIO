import { test } from "node:test";
import assert from "node:assert/strict";
import { supabase } from "../db/client.js";

test("Supabase connection test", async () => {
  // Verify we can reach Supabase by querying the settings table
  const { data, error } = await supabase
    .from("settings")
    .select("key, value")
    .limit(1);

  assert.ok(!error, `Supabase query should not error: ${error?.message ?? ""}`);
  assert.ok(Array.isArray(data), "Should return an array");
});
