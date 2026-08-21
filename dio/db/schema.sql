-- DIO Database Schema v1
-- All structured domain state lives here, not in the LLM's memory.
-- Soft status transitions only — never DELETE rows, always update status.

PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

-- ============================================================
-- MEDICATIONS
-- ============================================================

CREATE TABLE IF NOT EXISTS medications (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  dose TEXT,
  schedule_time TEXT NOT NULL,          -- e.g. '08:00,20:00' for twice daily
  active BOOLEAN DEFAULT 1,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS med_logs (
  id INTEGER PRIMARY KEY,
  medication_id INTEGER NOT NULL REFERENCES medications(id),
  taken_at TEXT,                         -- actual time taken (null if missed)
  status TEXT CHECK(status IN ('pending','taken','missed','snoozed')) DEFAULT 'pending',
  scheduled_for TEXT NOT NULL,           -- when it was supposed to be taken
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_med_logs_medication ON med_logs(medication_id);
CREATE INDEX IF NOT EXISTS idx_med_logs_status ON med_logs(status);
CREATE INDEX IF NOT EXISTS idx_med_logs_scheduled ON med_logs(scheduled_for);

-- ============================================================
-- NUTRITION → Provided by installed skill: diet-tracker
-- ============================================================

-- ============================================================
-- EXERCISE
-- ============================================================

CREATE TABLE IF NOT EXISTS workout_logs (
  id INTEGER PRIMARY KEY,
  type TEXT,                             -- e.g. 'running', 'weights', 'yoga'
  duration_min INTEGER,
  notes TEXT,
  logged_at TEXT DEFAULT (datetime('now'))
);

-- ============================================================
-- SLEEP
-- ============================================================

CREATE TABLE IF NOT EXISTS sleep_logs (
  id INTEGER PRIMARY KEY,
  sleep_time TEXT,                       -- ISO 8601 or HH:MM
  wake_time TEXT,
  quality TEXT,                          -- optional subjective quality note
  logged_at TEXT DEFAULT (datetime('now'))
);

-- ============================================================
-- MINDFULNESS → Provided by installed skill (habit-flow-skill or similar)
-- ============================================================

-- ============================================================
-- LEARNING / GOAL TRACKING
-- ============================================================

CREATE TABLE IF NOT EXISTS goals (
  id INTEGER PRIMARY KEY,
  category TEXT,                         -- e.g. 'DSA', 'system-design', 'language'
  topic TEXT NOT NULL,
  status TEXT CHECK(status IN ('not_started','in_progress','strong','done','archived')) DEFAULT 'not_started',
  notes TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_goals_status ON goals(status);
CREATE INDEX IF NOT EXISTS idx_goals_category ON goals(category);

-- ============================================================
-- PROJECTS
-- ============================================================

CREATE TABLE IF NOT EXISTS projects (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  status TEXT CHECK(status IN ('planned','in_progress','blocked','done','archived')) DEFAULT 'planned',
  created_at TEXT DEFAULT (datetime('now')),
  completed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_projects_status ON projects(status);

CREATE TABLE IF NOT EXISTS project_updates (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id),
  note TEXT NOT NULL,
  logged_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_project_updates_project ON project_updates(project_id);

-- ============================================================
-- INVENTORY
-- ============================================================

CREATE TABLE IF NOT EXISTS inventory_items (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT,                         -- e.g. 'kitchen', 'bathroom', 'office'
  quantity INTEGER,
  last_action_at TEXT,
  interval_days INTEGER,                 -- restock/replace interval
  notes TEXT,
  active BOOLEAN DEFAULT 1,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_inventory_active ON inventory_items(active);

-- ============================================================
-- JOURNAL
-- ============================================================

CREATE TABLE IF NOT EXISTS journal_entries (
  id INTEGER PRIMARY KEY,
  prompt TEXT,                           -- optional prompt that triggered the entry
  content TEXT NOT NULL,
  photo_ref TEXT,
  mood TEXT,                             -- optional mood tag
  logged_at TEXT DEFAULT (datetime('now'))
);

-- ============================================================
-- PENDING REPLIES (RELATIONSHIPS)
-- ============================================================

CREATE TABLE IF NOT EXISTS pending_replies (
  id INTEGER PRIMARY KEY,
  contact_name TEXT NOT NULL,
  channel TEXT,                          -- e.g. 'whatsapp', 'email', 'telegram'
  message_summary TEXT,
  received_at TEXT DEFAULT (datetime('now')),
  importance TEXT CHECK(importance IN ('normal','important')) DEFAULT 'normal',
  resolved BOOLEAN DEFAULT 0,
  resolved_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_pending_replies_resolved ON pending_replies(resolved);
CREATE INDEX IF NOT EXISTS idx_pending_replies_importance ON pending_replies(importance);

-- ============================================================
-- TODOS → Provided by installed skill: todo (openclaw/skills)
-- ============================================================

-- ============================================================
-- CALENDAR EVENTS → Provided by installed skill: google-workspace
-- ============================================================

-- ============================================================
-- ACTIVITY LOG (catch-all for unstructured input)
-- ============================================================

CREATE TABLE IF NOT EXISTS activity_log (
  id INTEGER PRIMARY KEY,
  content TEXT NOT NULL,
  modality TEXT CHECK(modality IN ('text','voice','photo')) DEFAULT 'text',
  inferred_domain TEXT,                  -- best-guess classification, nullable
  logged_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_activity_log_domain ON activity_log(inferred_domain);
CREATE INDEX IF NOT EXISTS idx_activity_log_logged ON activity_log(logged_at);

-- ============================================================
-- GENERIC RECURRENCE / CONFIRMATION ENGINE
-- ============================================================

CREATE TABLE IF NOT EXISTS recurring_tasks (
  id INTEGER PRIMARY KEY,
  domain TEXT NOT NULL,                  -- 'medication','inventory','habit','relationship','calendar_prep','misc'
  ref_id INTEGER,                        -- optional FK into domain table (e.g. medications.id, pending_replies.id)
  description TEXT NOT NULL,
  interval_type TEXT CHECK(interval_type IN ('fixed_time','every_n_days','conditional')) NOT NULL,
  interval_value TEXT NOT NULL,          -- e.g. '08:00,20:00' or '30' (days) or condition description
  last_triggered_at TEXT,
  next_trigger_at TEXT,
  confirmation_required BOOLEAN DEFAULT 1,
  autonomy_tier INTEGER CHECK(autonomy_tier IN (1,2,3)) DEFAULT 2,
  -- Trial/rollback state
  trial_state TEXT CHECK(trial_state IN ('stable','trialing','reverted')) DEFAULT 'stable',
  previous_value TEXT,                   -- stored prior value for rollback
  trial_started_at TEXT,
  revert_count INTEGER DEFAULT 0,        -- if >= 2, force Tier 3 for future proposals
  -- Metadata
  active BOOLEAN DEFAULT 1,
  created_by TEXT CHECK(created_by IN ('user','reasoning_job')) DEFAULT 'user',
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_recurring_tasks_domain ON recurring_tasks(domain);
CREATE INDEX IF NOT EXISTS idx_recurring_tasks_active ON recurring_tasks(active);
CREATE INDEX IF NOT EXISTS idx_recurring_tasks_next ON recurring_tasks(next_trigger_at);

CREATE TABLE IF NOT EXISTS confirmations (
  id INTEGER PRIMARY KEY,
  recurring_task_id INTEGER NOT NULL REFERENCES recurring_tasks(id),
  scheduled_for TEXT NOT NULL,
  responded_at TEXT,
  status TEXT CHECK(status IN ('pending','confirmed','declined','ignored')) DEFAULT 'pending',
  notes TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_confirmations_task ON confirmations(recurring_task_id);
CREATE INDEX IF NOT EXISTS idx_confirmations_status ON confirmations(status);
CREATE INDEX IF NOT EXISTS idx_confirmations_scheduled ON confirmations(scheduled_for);

-- ============================================================
-- REASONING JOB OUTPUT
-- ============================================================

CREATE TABLE IF NOT EXISTS proposed_insights (
  id INTEGER PRIMARY KEY,
  kind TEXT CHECK(kind IN ('observation','task_adjustment','new_task')) NOT NULL,
  target_task_id INTEGER REFERENCES recurring_tasks(id),
  summary TEXT NOT NULL,
  evidence TEXT,                          -- supporting data summary
  confidence REAL,                       -- 0.0 to 1.0
  proposed_change TEXT,                  -- JSON describing the proposed modification
  status TEXT CHECK(status IN ('pending','auto_applied','approved','rejected')) DEFAULT 'pending',
  applied_at TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_insights_status ON proposed_insights(status);
CREATE INDEX IF NOT EXISTS idx_insights_target ON proposed_insights(target_task_id);
