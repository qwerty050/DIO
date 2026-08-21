<div align="center">

# 🦆 DIO — Ducks In Order

**An AI-powered executive-function partner that helps you keep your life together.**

*Track what matters. Notice when things slip. Get nudged back on track — without being annoyed.*

[![Built on OpenClaw](https://img.shields.io/badge/built%20on-OpenClaw-blue?style=flat-square)](#architecture)
[![Node.js](https://img.shields.io/badge/node-v22+-339933?style=flat-square&logo=node.js&logoColor=white)](#)
[![Supabase](https://img.shields.io/badge/database-Supabase-3ECF8E?style=flat-square&logo=supabase&logoColor=white)](#)
[![Telegram](https://img.shields.io/badge/chat-Telegram-26A5E4?style=flat-square&logo=telegram&logoColor=white)](#talk-to-dio)

</div>

---

DIO is not a generic chatbot or another productivity app. It's a persistent, opinionated AI companion designed specifically for people who struggle with executive function — keeping track of medications, staying on top of routines, remembering to reply to messages, and following through on goals.

It knows your habits, remembers what you told it last week, and will call you out (gently) when you're avoiding something. Think of it as a brutally competent friend who has unfortunately become responsible for keeping your life together.

> *"i am on your side. unfortunately, i have receipts."*  
> — DIO

---

## What Can DIO Do?

### 💊 Medication Management
Your medication schedule is sacred. DIO tracks doses, sends reminders, and logs adherence — but will **never** silently change a dose, schedule, or reminder. Every medication change requires your explicit approval, no exceptions. This is the highest-safety feature in the system, with a triple-guard lock to prevent accidental modifications.

### 📅 Calendar & Smart Prep
DIO connects to your Google Calendar and doesn't just show you what's next — it thinks ahead. Flag a meeting as important and DIO will automatically schedule a prep nudge beforehand, so you're not walking in cold.

### ✅ Tasks & Todos
Add tasks naturally in conversation ("remind me to buy groceries this evening") and DIO tracks them. Ask what's pending, mark things done, and DIO keeps the list clean without you needing to open another app.

### 🔁 Intelligent Recurring Routines
This is where DIO shines. Most reminder apps fire a notification and forget about it. DIO uses a **tiered recurrence engine** that adapts to your behavior:
- Missed a task? DIO escalates intelligently based on context, not just time.
- A schedule tweak isn't working? DIO monitors your next few completions and **automatically rolls back** changes that make things worse.
- Check-ins happen at slightly randomized times so they feel natural, not robotic.

### 📝 Journaling
A simple, structured daily journal. Tell DIO what happened, what you're thinking about, or what went well. It stores entries cleanly and can surface patterns over time.

### 🎯 Goals & Projects
Track personal goals and active projects with structured updates. DIO keeps an eye on velocity and progress so you can see whether you're actually moving forward or just reorganizing your plans for the third time.

### 📦 Inventory & Restocking
Track household items with custom restock intervals. DIO knows when you're running low and nudges you before you run out — not after.

### 💬 Pending Replies
Tell DIO you need to reply to someone, and it'll keep track until you do. No more "I'll get back to them later" turning into "I forgot for two weeks."

### 🍎 Diet & Nutrition
Log meals in plain language ("I had two eggs and toast for breakfast") and DIO handles the rest using structured nutrition tracking.

### 🧠 Memory That Matters
DIO remembers the things you mention in passing — preferences, context about people in your life, recurring frustrations. It uses this to make interactions feel natural. When it nudges you about a workout, it might also note that you've been stressed about a project and suggest a lighter session.

### 🔍 Weekly Pattern Mining
Once a week, DIO analyzes your data — adherence rates, themes in your journal, project velocity — to surface insights and spot trends you might not notice yourself.

### 🎲 Random Check-Ins
DIO doesn't just wait for you to come to it. It proactively reaches out at random intervals to ask how you're doing, what you're working on, or if something slipped. A built-in sleep detection hook ensures it won't bother you at 3 AM.

---

## Talk to DIO

DIO lives wherever you are:

- **Telegram** — message your DIO bot on the go, just like texting a friend.
- **Dashboard** — a sleek, dark-mode web dashboard that gives you an at-a-glance view of your day: schedule, medication adherence, active goals, pending replies, and recent insights. It auto-updates every 60 seconds with live data.

---

## How DIO Thinks

DIO operates on a clear **autonomy tier** system:

| Tier | What DIO Can Do | Example |
|------|----------------|---------|
| **Tier 1** | Act silently, tell you after | Log a meal you described, file an activity note |
| **Tier 2** | Trial small changes, auto-rollback if they fail | Shift a reminder by 15 minutes, adjust a routine |
| **Tier 3** | Always ask first, never act alone | Anything involving medications, sending messages on your behalf |

This means DIO is helpful without being dangerous. It handles the boring stuff automatically, experiments carefully with routine tweaks, and always asks permission for anything high-stakes.

---

## Personality

DIO is not your typical assistant. It has a personality — dry, direct, warm underneath the sarcasm, and mildly exasperated by your more predictable habits.

> *"you've reorganized the plan three times. at some point we're going to have to do the thing the plan was supposedly for."*

> *"technically, yes, you can do that. i strongly recommend experiencing the consequences of literally any other option."*

It won't say "Amazing!" or "You've got this!" unless it's genuinely warranted. No therapy-speak, no corporate assistant voice, no fake enthusiasm. Just honest, competent support from something that actually remembers what you told it.

---

## Architecture

DIO is built on top of [OpenClaw](https://openclaw.dev) and uses a modular skill-based architecture:

- **Custom DIO tools** handle the high-value, specialized features: medications, recurrence engine, check-ins, journaling, goals, projects, inventory, and pending replies.
- **Community OpenClaw skills** handle the standard stuff: Google Calendar/Gmail/Drive, todo lists, nutrition tracking, and working memory — so DIO doesn't reinvent the wheel.
- **Supabase (PostgreSQL)** stores all structured data across 16 normalized tables.
- **Vite + React dashboard** provides a visual overview, polling both the database and live OpenClaw skill outputs.

---

## Getting Started

→ **[Installation & Setup Guide](INSTALLATION.md)**

The full setup guide covers prerequisites, database configuration, Telegram integration, OpenClaw skill installation, and how to run the dashboard.

---

## Project Structure

```
DIO/
├── workspace/          # Agent persona (SOUL.md), operational rules (AGENTS.md), and skills
│   ├── SOUL.md         # DIO's personality and boundaries
│   ├── AGENTS.md       # Operational rules and autonomy tiers
│   └── skills/         # 10 custom skill definitions
├── dio/                # Backend plugin (TypeScript)
│   ├── src/tools/      # Custom tool implementations
│   └── db/             # Database schema
├── dashboard/          # Web dashboard (Vite + React)
│   ├── src/            # Frontend source
│   └── server.js       # Backend API server
└── .env                # Environment variables (Supabase credentials)
```

---

## License

This project is a personal executive-function assistant. Use it, fork it, adapt it to your own needs.
