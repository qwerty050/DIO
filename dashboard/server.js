import express from 'express';
import cors from 'cors';
import Database from 'better-sqlite3';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const app = express();
app.use(cors());
app.use(express.json());

// Connect to the DIO database
const DB_PATH = join(__dirname, '../dio/data/dio.db');
let db;
try {
  db = new Database(DB_PATH, { fileMustExist: true });
} catch (e) {
  console.error('Could not connect to database at', DB_PATH);
  console.error(e);
}

// Helper function to safely query DB
function queryAll(sql, params = []) {
  if (!db) return [];
  try {
    return db.prepare(sql).all(...params);
  } catch (e) {
    console.error('DB Query Error:', e);
    return [];
  }
}

// ---------------------------------------------------------
// Endpoints
// ---------------------------------------------------------

app.get('/api/medications', (req, res) => {
  const medications = queryAll(`
    SELECT id, name, dose, schedule_time, active
    FROM medications
    WHERE active = 1
  `);

  // Map to format dashboard expects
  const medsFormatted = medications.map(med => {
    // Determine status (just a simple mock based on schedule for now, 
    // ideally we'd join with medication_logs to see if taken today)
    // We'll fetch today's logs
    const logs = queryAll(`
      SELECT status, taken_at
      FROM medication_logs
      WHERE medication_id = ? AND date(scheduled_for) = date('now', 'localtime')
      ORDER BY id DESC LIMIT 1
    `, [med.id]);

    const lastLog = logs[0];
    let statusText = `Scheduled ${med.schedule_time}`;
    let ok = null; // null = pending, true = taken, false = missed

    if (lastLog) {
      if (lastLog.status === 'taken') {
        ok = true;
        statusText = `Taken ${lastLog.taken_at ? lastLog.taken_at.split('T')[1].slice(0, 5) : 'today'}`;
      } else if (lastLog.status === 'missed') {
        ok = false;
        statusText = 'Missed';
      }
    }

    return {
      id: med.id,
      name: med.name,
      dose: med.dose,
      status: statusText,
      ok
    };
  });

  res.json(medsFormatted);
});

app.get('/api/adherence', (req, res) => {
  // Simplified adherence: returning a mock pattern or simple query
  // Real implementation would group by date for the last 7 days.
  const days = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
  const data = days.map(d => ({
    day: d,
    value: Math.floor(Math.random() * 40) + 60 // Mocking 60-100% adherence for visual
  }));
  res.json(data);
});

app.get('/api/focus', (req, res) => {
  const goals = queryAll(`SELECT id, topic as title, category, status, 'Goal' as type FROM goals WHERE status != 'archived'`);
  const projects = queryAll(`SELECT id, name as title, status, 'Project' as type FROM projects WHERE status != 'archived'`);

  const allFocus = [...goals, ...projects].map(item => ({
    title: item.title,
    category: item.type === 'Goal' ? (item.category || 'Goal') : 'Project',
    status: item.status,
    meta: ''
  })).slice(0, 5); // Limit to top 5

  res.json(allFocus);
});

app.get('/api/replies', (req, res) => {
  const replies = queryAll(`
    SELECT id, contact_name as name, channel, message_summary as summary, importance, created_at
    FROM pending_replies
    WHERE resolved = 0
    ORDER BY created_at DESC
  `);

  const formatted = replies.map(r => ({
    name: r.name,
    channel: r.channel || 'Unknown',
    summary: r.summary || 'Needs reply',
    time: r.created_at, // Could format relative time here
    important: r.importance === 'important'
  }));

  res.json(formatted);
});

app.get('/api/insights', (req, res) => {
  const insights = queryAll(`
    SELECT title, summary as body, type
    FROM reasoning_insights
    WHERE status = 'pending' OR status = 'approved'
    ORDER BY created_at DESC LIMIT 3
  `);

  const formatted = insights.map(i => ({
    type: i.type === 'observation' ? 'Observation' : 'Task Adjustment',
    title: i.title,
    body: i.body,
    icon: i.type === 'observation' ? '💡' : '⚙️'
  }));

  res.json(formatted);
});

app.get('/api/schedule', async (req, res) => {
  let scheduleItems = [];

  // 1. Fetch Local Recurring Tasks (Nudges, Prep)
  const tasks = queryAll(`
    SELECT id, domain, description, next_due_at
    FROM recurring_tasks
    WHERE active = 1 AND date(next_due_at) = date('now', 'localtime')
    ORDER BY next_due_at ASC
  `);

  tasks.forEach(t => {
    scheduleItems.push({
      title: t.description,
      time: t.next_due_at ? t.next_due_at.split('T')[1].slice(0, 5) : 'All Day',
      status: 'upcoming',
      type: 'nudge'
    });
  });

  // 2. Fetch live Google Calendar events via OpenClaw
  try {
    const { stdout } = await execAsync('openclaw call google-calendar:list_events --args "{}"');
    const jsonMatch = stdout.match(/\\[.*\\]/s);
    if (jsonMatch) {
      const events = JSON.parse(jsonMatch[0]);
      events.forEach(e => {
        scheduleItems.push({
          title: e.summary,
          time: (e.start.dateTime || e.start.date).split('T')[1]?.slice(0,5) || 'All Day',
          status: 'upcoming',
          type: 'calendar'
        });
      });
    }
  } catch (e) {
    console.error('Failed to fetch calendar:', e);
  }

  // 3. Fetch live Todos via OpenClaw
  try {
    const { stdout } = await execAsync('openclaw call todo:list_tasks --args "{}"');
    const jsonMatch = stdout.match(/\\[.*\\]/s);
    if (jsonMatch) {
      const todos = JSON.parse(jsonMatch[0]);
      todos.forEach(t => {
        scheduleItems.push({
          title: t.title,
          time: 'Due',
          status: t.status === 'completed' ? 'done' : 'pending',
          type: 'task'
        });
      });
    }
  } catch (e) {
    console.error('Failed to fetch todos:', e);
  }

  res.json(scheduleItems);
});

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
  console.log(`Dashboard API server running on http://localhost:${PORT}`);
});
