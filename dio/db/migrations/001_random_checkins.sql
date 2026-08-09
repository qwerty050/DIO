-- Migration to support random check-ins
-- Extends recurring_tasks and activity_log, adds settings and checkins tables.

BEGIN TRANSACTION;

-- 1. Create settings table
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

INSERT OR IGNORE INTO settings (key, value) VALUES
  ('quiet_hours_start', '22:00'),
  ('quiet_hours_end', '08:00');

-- 2. Create checkins table
CREATE TABLE IF NOT EXISTS checkins (
  id INTEGER PRIMARY KEY,
  recurring_task_id INTEGER REFERENCES recurring_tasks(id),
  sent_at TEXT DEFAULT CURRENT_TIMESTAMP,
  message_sent TEXT,
  context_snapshot TEXT,               -- JSON: which todos/events/goals/memory were considered
  reply_content TEXT,
  reply_received_at TEXT,
  status TEXT CHECK(status IN ('awaiting_reply','replied','ignored')) DEFAULT 'awaiting_reply'
);

-- 3. Rebuild recurring_tasks to update CHECK constraint and add next_due_at
CREATE TABLE recurring_tasks_new (
  id INTEGER PRIMARY KEY,
  domain TEXT NOT NULL,
  ref_id INTEGER,
  description TEXT NOT NULL,
  interval_type TEXT CHECK(interval_type IN ('fixed_time','every_n_days','conditional','jittered_interval')) NOT NULL,
  interval_value TEXT NOT NULL,
  last_triggered_at TEXT,
  next_trigger_at TEXT,
  next_due_at TEXT, -- NEW COLUMN
  confirmation_required BOOLEAN DEFAULT 1,
  autonomy_tier INTEGER CHECK(autonomy_tier IN (1,2,3)) DEFAULT 2,
  trial_state TEXT CHECK(trial_state IN ('stable','trialing','reverted')) DEFAULT 'stable',
  previous_value TEXT,
  trial_started_at TEXT,
  revert_count INTEGER DEFAULT 0,
  active BOOLEAN DEFAULT 1,
  created_by TEXT CHECK(created_by IN ('user','reasoning_job')) DEFAULT 'user',
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

INSERT INTO recurring_tasks_new (
  id, domain, ref_id, description, interval_type, interval_value,
  last_triggered_at, next_trigger_at, confirmation_required,
  autonomy_tier, trial_state, previous_value, trial_started_at,
  revert_count, active, created_by, created_at, updated_at
)
SELECT 
  id, domain, ref_id, description, interval_type, interval_value,
  last_triggered_at, next_trigger_at, confirmation_required,
  autonomy_tier, trial_state, previous_value, trial_started_at,
  revert_count, active, created_by, created_at, updated_at
FROM recurring_tasks;

DROP TABLE recurring_tasks;
ALTER TABLE recurring_tasks_new RENAME TO recurring_tasks;

CREATE INDEX IF NOT EXISTS idx_recurring_tasks_domain ON recurring_tasks(domain);
CREATE INDEX IF NOT EXISTS idx_recurring_tasks_active ON recurring_tasks(active);
CREATE INDEX IF NOT EXISTS idx_recurring_tasks_next ON recurring_tasks(next_trigger_at);

-- 4. Rebuild activity_log to update CHECK constraint and add trigger column
CREATE TABLE activity_log_new (
  id INTEGER PRIMARY KEY,
  content TEXT NOT NULL,
  modality TEXT CHECK(modality IN ('text','voice','photo')) DEFAULT 'text',
  inferred_domain TEXT,
  trigger TEXT CHECK(trigger IN ('user_initiated','checkin_reply','other')) DEFAULT 'user_initiated', -- NEW COLUMN
  logged_at TEXT DEFAULT (datetime('now'))
);

INSERT INTO activity_log_new (id, content, modality, inferred_domain, logged_at)
SELECT id, content, modality, inferred_domain, logged_at FROM activity_log;

DROP TABLE activity_log;
ALTER TABLE activity_log_new RENAME TO activity_log;

CREATE INDEX IF NOT EXISTS idx_activity_log_domain ON activity_log(inferred_domain);
CREATE INDEX IF NOT EXISTS idx_activity_log_logged ON activity_log(logged_at);

-- 5. Seed one recurring_tasks row on setup
INSERT INTO recurring_tasks
  (domain, description, interval_type, interval_value, confirmation_required, autonomy_tier, created_by)
VALUES
  ('checkin', 'Random state check-in', 'jittered_interval',
   '{"base_minutes":45,"jitter_minutes":10}', 0, 2, 'user');

COMMIT;
