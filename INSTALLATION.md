# Installation & Setup Guide

This guide covers everything you need to get DIO running from scratch.

---

## 1. Prerequisites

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

---

## 2. Cloning and Setup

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

---

## 3. Database (Supabase)

DIO uses [Supabase](https://supabase.com) (hosted PostgreSQL) as its database. The schema lives at [`dio/db/supabase_schema.sql`](dio/db/supabase_schema.sql).

**Required environment variables** (set in `.env` at the project root):

| Variable | Description |
|----------|-------------|
| `SUPABASE_URL` | Your Supabase project URL (e.g. `https://xxx.supabase.co`) |
| `SUPABASE_SECRET_KEY` | Service role key (starts with `sb_secret_`) |

Both the DIO plugin and the dashboard server read these from the environment. The dashboard additionally loads them from `.env` via `dotenv`.

---

## 4. Telegram Integration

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

## 5. OpenClaw Skills & Dependencies

DIO offloads standard capabilities to existing OpenClaw skills. Install these before running the agent.

### 5.1 Install Skills

```bash
# Local DIO skills (from the workspace)
openclaw skills install ./workspace/skills

# Google Workspace (Calendar, Gmail, Drive)
openclaw skills install google-workspace

# Todo management
openclaw skills install todo

# Diet and nutrition tracking
openclaw skills install diet-tracker

# Working memory
openclaw skills install agent-brain
```

### 5.2 Secrets and Credentials

Ensure your OAuth credentials and API keys are configured:

```bash
# For google-workspace (Calendar, Gmail, Drive)
openclaw secret set GOOGLE_CLIENT_ID <your-client-id>
openclaw secret set GOOGLE_CLIENT_SECRET <your-client-secret>
openclaw secret set GOOGLE_REFRESH_TOKEN <your-refresh-token>

# The google-workspace skill defaults to 'primary' calendar, but you can override:
openclaw secret set GOOGLE_CALENDAR_ID primary
```

---

## 6. Running the Dashboard

To start the dashboard locally:

```bash
cd dashboard
npm run dev
# In a separate terminal, start the backend API:
node server.js
```

---

## 7. Manual Testing Guide

Run through these test cases interacting directly with the DIO agent to verify everything is wired up correctly.

### Google Calendar & Prep Nudges
1. **List Events:** Ask the agent, *"What's on my calendar for tomorrow?"*
2. **Create Event:** Tell the agent, *"Schedule a 30-minute sync with Sarah tomorrow at 2 PM."*
3. **Flag Important:** Tell the agent, *"Flag the sync with Sarah as important."* (Triggers the custom DIO recurrence engine to schedule a prep nudge).

### Todo Management
1. **Add Task:** Tell the agent, *"Remind me to buy groceries this evening."*
2. **List Tasks:** Ask, *"What are my pending tasks?"*
3. **Complete Task:** Tell the agent, *"I bought the groceries."*

### Triage and Pending Replies
1. **Activity Logging:** Tell the agent, *"I just read an interesting article about local-first software."*
2. **Pending Reply:** Tell the agent, *"Remind me to reply to Mom's email about the holidays."*
3. **Resolve Reply:** Tell the agent, *"I finally emailed Mom back."*

### Diet and Nutrition Tracking
1. **Log Meal:** Tell the agent, *"I had 2 scrambled eggs and a slice of sourdough toast for breakfast."*

### Working Memory
1. **Store Fact:** Tell the agent, *"By the way, I prefer to be reminded only once for non-critical tasks."*
2. **Retrieve Fact:** In a separate context, ask, *"How many times do I like to be reminded about things?"*

### Recurrence Engine
1. **Check Due Tasks:** Manually trigger the cron job simulation or call `dio_recurrence_check` directly to ensure nudges trigger.
