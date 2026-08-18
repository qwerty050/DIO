# DIO (Ducks In Order)

DIO is an executive-function assistant built on top of OpenClaw. It provides a specialized dashboard and a set of custom tools designed to help manage medications, projects, recurring routines, and working memory, seamlessly integrating with standard external tools via OpenClaw skills.

---

## 1. Fresh Installation Setup Guide

### Prerequisites

You will need Git, Node.js (v22+), npm, and the OpenClaw CLI.

```bash
# 1. Install Node.js v22+
# macOS:
brew install node
# Linux (using NodeSource):
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs

# 2. Install the OpenClaw CLI globally
npm install -g openclaw-cli
```

### Cloning and Setup

```bash
# 1. Clone the DIO repository
git clone https://github.com/qwerty050/DIO
cd DIO

# 2. Configure environment variables
cp .env.example .env
# Edit .env and fill in your Supabase credentials:
#   SUPABASE_URL=https://your-project.supabase.co
#   SUPABASE_SECRET_KEY=sb_secret_xxx

# 3. Set up the database
# Copy the contents of dio/db/supabase_schema.sql and run it in your
# Supabase SQL Editor (https://supabase.com/dashboard → SQL Editor → New query).
# This creates all 16 tables, indexes, and seed data.

# 4. Install dependencies for the DIO backend plugin
cd dio
npm install
npm run build

# 5. Install the DIO backend plugin into OpenClaw
openclaw plugins install ./
openclaw gateway restart

# 6. Install dependencies for the Dashboard
cd ../dashboard
npm install
npm run build
```

### Database (Supabase)

DIO uses [Supabase](https://supabase.com) (hosted PostgreSQL) as its database. The schema lives at [`dio/db/supabase_schema.sql`](dio/db/supabase_schema.sql).

**Required environment variables** (set in `.env` at the project root):

| Variable | Description |
|----------|-------------|
| `SUPABASE_URL` | Your Supabase project URL (e.g. `https://xxx.supabase.co`) |
| `SUPABASE_SECRET_KEY` | Service role key (starts with `sb_secret_`) |

Both the DIO plugin and the dashboard server read these from the environment. The dashboard additionally loads them from `.env` via `dotenv`.

### Telegram Integration Setup
To interact with your DIO agent on the go, you can integrate Telegram:

1. Create a new bot on Telegram by messaging **@BotFather** and using the `/newbot` command.
2. Copy the API Token provided by BotFather.
3. Configure the secret in OpenClaw:
   ```bash
   openclaw secret set TELEGRAM_BOT_TOKEN <your-bot-token>
   ```
4. Link the integration:
   ```bash
   openclaw integrations add telegram
   ```
5. Message your bot on Telegram to begin interacting with DIO!

---

## 2. Migration & Dependencies

DIO offloads standard capabilities to existing OpenClaw skills. You need to install these skills before running the agent.

### Step 2.1: Install the OpenClaw Skills
Install the local DIO skills and the external OpenClaw skills that replace the older custom DIO implementations:

```bash
# Local DIO skills (from the workspace)
openclaw skills install ./workspace/skills

# Google Calendar
openclaw skills install https://clawhub.ai/adrianmiller99/skills/google-calendar

# Todo management
openclaw skills install todo

# Diet and nutrition tracking
openclaw skills install diet-tracker

# Gmail ingestion / workspace integration
openclaw skills install google-workspace

# Working memory
openclaw skills install agent-brain
```

### Step 2.2: Secrets and Credentials Setup
Ensure your OAuth credentials and API keys are available in the environment, as the new skills rely on them:

```bash
# For google-calendar and google-workspace
openclaw secret set GOOGLE_CLIENT_ID <your-client-id>
openclaw secret set GOOGLE_CLIENT_SECRET <your-client-secret>
openclaw secret set GOOGLE_REFRESH_TOKEN <your-refresh-token>

# The google-calendar skill defaults to 'primary' calendar, but you can override:
openclaw secret set GOOGLE_CALENDAR_ID primary
```

---

## 3. Manual Testing Guide

Run through these test cases interacting directly with the DIO agent to ensure the skills integrate seamlessly with the custom DIO logic.

### Test Area 1: Google Calendar & Prep Nudges
1. **List Events:** Ask the agent, *"What's on my calendar for tomorrow?"*
2. **Create Event:** Tell the agent, *"Schedule a 30-minute sync with Sarah tomorrow at 2 PM."*
3. **Flag Important (Wiring Test):** Tell the agent, *"Flag the sync with Sarah as important."* (This triggers the custom DIO `recurrence-engine` to schedule a prep nudge).

### Test Area 2: Todo Management
1. **Add Task:** Tell the agent, *"Remind me to buy groceries this evening."*
2. **List Tasks:** Ask, *"What are my pending tasks?"*
3. **Complete Task:** Tell the agent, *"I bought the groceries."*

### Test Area 3: Triage and Pending Replies
1. **Activity Logging:** Tell the agent, *"I just read an interesting article about local-first software."* (Should route to `dio_activity_log`).
2. **Pending Reply:** Tell the agent, *"Remind me to reply to Mom's email about the holidays."*
3. **Resolve Reply:** Tell the agent, *"I finally emailed Mom back."*

### Test Area 4: Diet and Nutrition Tracking
1. **Log Meal:** Tell the agent, *"I had 2 scrambled eggs and a slice of sourdough toast for breakfast."*

### Test Area 5: Working Memory (Agent Brain)
1. **Store Fact:** Tell the agent, *"By the way, I prefer to be reminded only once for non-critical tasks."*
2. **Retrieve Fact:** In a separate context or query, ask, *"How many times do I like to be reminded about things?"*

### Test Area 6: Recurrence Engine (Background Job)
1. **Check Due Tasks:** Manually trigger the cron job simulation or call `dio_recurrence_check` directly to ensure nudges trigger.

---

## 4. Architecture Walkthrough

### What Changed: Skill Reuse
DIO originally had custom implementations for everything. We have removed custom redundant code in favor of OpenClaw community skills:
- **Calendar** → replaced by `google-calendar` skill.
- **Todos** → replaced by `todo` skill.
- **Nutrition** → replaced by `diet-tracker` skill.
- **Memory Hooks** → replaced by `agent-brain` skill.
- **Message Triage** → replaced by `google-workspace` + `pending-replies` rules.

### What Remains (Custom DIO Tools)
These components remain highly customized for DIO's executive-function needs:
- **Medication:** Highest-stakes, triple-guard autonomy lock is custom.
- **Journal:** Simple structured write.
- **Goals/Projects:** Personal schema, no generic equivalent.
- **Inventory:** Custom restock intervals.
- **Pending replies:** DIO-specific wiring into `recurring_tasks`.
- **Recurrence engine:** Tiered auto-apply/rollback logic is the core novel design.
- **Reasoning job:** Weekly pattern mining.
- **Random Check-Ins:** Proactive, randomly-timed check-ins that query the user's state, powered by a jittered scheduling engine and a sleep detection hook.

### Database
DIO stores all structured domain state in **Supabase** (PostgreSQL). The schema is defined in [`dio/db/supabase_schema.sql`](dio/db/supabase_schema.sql) and includes 16 tables covering medications, goals, projects, inventory, journal, pending replies, activity logs, recurring tasks, confirmations, insights, settings, and check-ins.

### Dashboard Wiring
The project includes a Vite+React dashboard (`dashboard/`) wired to live data:
1. **Backend API (`dashboard/server.js`)**: Connects to Supabase to serve medications, focus goals, and insights.
2. **Live Integration**: The dashboard backend dynamically runs `openclaw call google-calendar:list_events` and `openclaw call todo:list_tasks` to fetch and render your real-time schedule directly into the UI.
3. **Frontend (`dashboard/src/main.ts`)**: Auto-polls data every 60 seconds.

## Running the Dashboard
To start the dashboard locally:
```bash
cd dashboard
npm run dev
# In a separate terminal, start the backend API:
node server.js
```
