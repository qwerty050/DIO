import { test } from "node:test";
import assert from "node:assert/strict";
import { getDb } from "../db/client.js";

test("Database initialization test", () => {
  const db = getDb();
  assert.ok(db, "Database should initialize successfully");
  const result = db.prepare("SELECT 1 as val").get() as { val: number };
  assert.equal(result.val, 1, "Database query should return 1");
});
