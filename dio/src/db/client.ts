/**
 * DIO Database Client
 *
 * Thin wrapper around better-sqlite3. Opens/creates the SQLite database,
 * runs migrations, and exports typed helper functions for all tool modules.
 *
 * DB path is configurable via DIO_DB_PATH env var.
 * Default: <workspace>/dio/data/dio.db
 */

import Database from "better-sqlite3";
import { readFileSync, existsSync, readdirSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

const DEFAULT_DB_DIR = join(
  process.env.OPENCLAW_HOME ?? join(process.env.HOME ?? "~", "Projects", "DIO"),
  "dio",
  "data"
);

const DB_PATH = process.env.DIO_DB_PATH ?? join(DEFAULT_DB_DIR, "dio.db");

// ---------------------------------------------------------------------------
// Singleton connection
// ---------------------------------------------------------------------------

let _db: Database.Database | null = null;

export function getDb(): Database.Database {
  if (_db) return _db;

  // Ensure the data directory exists
  const dir = dirname(DB_PATH);
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }

  _db = new Database(DB_PATH);

  // Enable WAL mode for concurrent read safety
  _db.pragma("journal_mode = WAL");
  _db.pragma("foreign_keys = ON");

  // Run migrations on first connection
  runMigrations(_db);

  return _db;
}

/**
 * Close the database connection. Call this on graceful shutdown.
 */
export function closeDb(): void {
  if (_db) {
    _db.close();
    _db = null;
  }
}

// ---------------------------------------------------------------------------
// Query helpers — thin typed wrappers
// ---------------------------------------------------------------------------

/**
 * Run an INSERT/UPDATE/DELETE statement. Returns run result.
 */
export function run(
  sql: string,
  params?: Record<string, unknown> | unknown[]
): Database.RunResult {
  const db = getDb();
  const stmt = db.prepare(sql);
  return params ? stmt.run(params) : stmt.run();
}

/**
 * Get a single row. Returns undefined if no match.
 */
export function get<T = Record<string, unknown>>(
  sql: string,
  params?: Record<string, unknown> | unknown[]
): T | undefined {
  const db = getDb();
  const stmt = db.prepare(sql);
  return (params ? stmt.get(params) : stmt.get()) as T | undefined;
}

/**
 * Get all matching rows.
 */
export function all<T = Record<string, unknown>>(
  sql: string,
  params?: Record<string, unknown> | unknown[]
): T[] {
  const db = getDb();
  const stmt = db.prepare(sql);
  return (params ? stmt.all(params) : stmt.all()) as T[];
}

/**
 * Run multiple statements in a transaction. Rolls back on error.
 */
export function transaction<T>(fn: () => T): T {
  const db = getDb();
  return db.transaction(fn)();
}

// ---------------------------------------------------------------------------
// Migration runner
// ---------------------------------------------------------------------------

const MIGRATIONS_TABLE = `
  CREATE TABLE IF NOT EXISTS _migrations (
    id INTEGER PRIMARY KEY,
    filename TEXT NOT NULL UNIQUE,
    applied_at TEXT DEFAULT (datetime('now'))
  )
`;

function runMigrations(db: Database.Database): void {
  // Ensure migrations tracking table exists
  db.exec(MIGRATIONS_TABLE);

  // Determine migration directory — look relative to this file's location
  // In built form: dist/db/client.js → look for ../../dio/db/migrations/
  // We also check relative to the project root via env var
  const possibleDirs = [
    join(dirname(dirname(dirname(__filename))), "db", "migrations"),
    join(dirname(dirname(__filename)), "db", "migrations"),
    join(dirname(__filename), "migrations"),
  ];

  // Also try the schema.sql path directly
  const schemaPaths = [
    join(dirname(dirname(dirname(__filename))), "db", "schema.sql"),
    join(dirname(dirname(__filename)), "db", "schema.sql"),
    join(dirname(__filename), "schema.sql"),
  ];

  // Apply schema.sql as the base migration if not already applied
  for (const schemaPath of schemaPaths) {
    if (existsSync(schemaPath)) {
      const applied = db
        .prepare("SELECT 1 FROM _migrations WHERE filename = ?")
        .get("000_schema.sql");
      if (!applied) {
        const schema = readFileSync(schemaPath, "utf-8");
        db.exec(schema);
        db.prepare("INSERT INTO _migrations (filename) VALUES (?)").run(
          "000_schema.sql"
        );
      }
      break;
    }
  }

  // Apply numbered migrations in order
  for (const migrationsDir of possibleDirs) {
    if (!existsSync(migrationsDir)) continue;

    const files = readdirSync(migrationsDir)
      .filter((f) => f.endsWith(".sql"))
      .sort();

    for (const file of files) {
      const applied = db
        .prepare("SELECT 1 FROM _migrations WHERE filename = ?")
        .get(file);
      if (!applied) {
        const sql = readFileSync(join(migrationsDir, file), "utf-8");
        db.exec(sql);
        db.prepare("INSERT INTO _migrations (filename) VALUES (?)").run(file);
      }
    }
    break; // Use the first migrations dir found
  }
}

// ---------------------------------------------------------------------------
// Utility: get current ISO timestamp
// ---------------------------------------------------------------------------

export function now(): string {
  return new Date().toISOString().replace("T", " ").slice(0, 19);
}
