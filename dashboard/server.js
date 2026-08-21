import express from 'express';
import cors from 'cors';
import { createClient } from '@supabase/supabase-js';
import { config } from 'dotenv';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { exec } from 'child_process';
import { promisify } from 'util';

// Load .env from project root
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
config({ path: join(__dirname, '..', '.env') });

const execAsync = promisify(exec);

const app = express();
app.use(cors());
app.use(express.json());

// Connect to Supabase
const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SECRET_KEY;

if (!supabaseUrl || !supabaseKey) {
  console.error('Missing SUPABASE_URL or SUPABASE_SECRET_KEY environment variables.');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey);

// ---------------------------------------------------------
// Endpoints
// ---------------------------------------------------------

app.get('/api/medications', async (req, res) => {
  const { data: medications, error } = await supabase
    .from('medications')
    .select('id, name, dose, schedule_time, active')
    .eq('active', true);

  if (error) {
    console.error('DB Query Error:', error);
    return res.json([]);
  }

  // Map to format dashboard expects
  const medsFormatted = [];
  for (const med of medications ?? []) {
    // Fetch today's logs
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const todayEnd = new Date();
    todayEnd.setHours(23, 59, 59, 999);

    const { data: logs } = await supabase
      .from('med_logs')
      .select('status, taken_at')
      .eq('medication_id', med.id)
      .gte('scheduled_for', todayStart.toISOString())
      .lte('scheduled_for', todayEnd.toISOString())
      .order('id', { ascending: false })
      .limit(1);

    const lastLog = logs?.[0];
    let statusText = `Scheduled ${med.schedule_time}`;
    let ok = null; // null = pending, true = taken, false = missed

    if (lastLog) {
      if (lastLog.status === 'taken') {
        ok = true;
        statusText = `Taken ${lastLog.taken_at ? new Date(lastLog.taken_at).toTimeString().slice(0, 5) : 'today'}`;
      } else if (lastLog.status === 'missed') {
        ok = false;
        statusText = 'Missed';
      }
    }

    medsFormatted.push({
      id: med.id,
      name: med.name,
      dose: med.dose,
      status: statusText,
      ok
    });
  }

  res.json(medsFormatted);
});

app.get('/api/adherence', (req, res) => {
  // Simplified adherence: returning a mock pattern
  const days = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
  const data = days.map(d => ({
    day: d,
    value: Math.floor(Math.random() * 40) + 60
  }));
  res.json(data);
});

app.get('/api/focus', async (req, res) => {
  const { data: goals } = await supabase
    .from('goals')
    .select('id, topic, category, status')
    .neq('status', 'archived');

  const { data: projects } = await supabase
    .from('projects')
    .select('id, name, status')
    .neq('status', 'archived');

  const allFocus = [
    ...(goals ?? []).map(g => ({
      title: g.topic,
      category: g.category || 'Goal',
      status: g.status,
      meta: ''
    })),
    ...(projects ?? []).map(p => ({
      title: p.name,
      category: 'Project',
      status: p.status,
      meta: ''
    }))
  ].slice(0, 5);

  res.json(allFocus);
});

app.get('/api/replies', async (req, res) => {
  const { data: replies } = await supabase
    .from('pending_replies')
    .select('id, contact_name, channel, message_summary, importance, received_at')
    .eq('resolved', false)
    .order('received_at', { ascending: false });

  const formatted = (replies ?? []).map(r => ({
    name: r.contact_name,
    channel: r.channel || 'Unknown',
    summary: r.message_summary || 'Needs reply',
    time: r.received_at,
    important: r.importance === 'important'
  }));

  res.json(formatted);
});

app.get('/api/insights', async (req, res) => {
  const { data: insights } = await supabase
    .from('proposed_insights')
    .select('kind, summary, created_at')
    .in('status', ['pending', 'approved'])
    .order('created_at', { ascending: false })
    .limit(3);

  const formatted = (insights ?? []).map(i => ({
    type: i.kind === 'observation' ? 'Observation' : 'Task Adjustment',
    title: i.summary?.slice(0, 60) ?? '',
    body: i.summary,
    icon: i.kind === 'observation' ? '💡' : '⚙️'
  }));

  res.json(formatted);
});

app.get('/api/schedule', async (req, res) => {
  let scheduleItems = [];

  // 1. Fetch Local Recurring Tasks (Nudges, Prep)
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const todayEnd = new Date();
  todayEnd.setHours(23, 59, 59, 999);

  const { data: tasks } = await supabase
    .from('recurring_tasks')
    .select('id, domain, description, next_due_at')
    .eq('active', true)
    .gte('next_due_at', todayStart.toISOString())
    .lte('next_due_at', todayEnd.toISOString())
    .order('next_due_at');

  (tasks ?? []).forEach(t => {
    scheduleItems.push({
      title: t.description,
      time: t.next_due_at ? new Date(t.next_due_at).toTimeString().slice(0, 5) : 'All Day',
      status: 'upcoming',
      type: 'nudge'
    });
  });

  // 2. Fetch live Google Calendar events via OpenClaw
  try {
    const { stdout } = await execAsync('openclaw call google-workspace:list_events --args "{}"');
    const jsonMatch = stdout.match(/\[.*\]/s);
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
    const jsonMatch = stdout.match(/\[.*\]/s);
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
