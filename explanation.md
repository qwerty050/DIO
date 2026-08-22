# Technical Decisions in DIO

This document outlines the major architectural and technical choices made during the development of DIO (Ducks In Order), an executive-function assistant. Each decision is broken down using the STAR method (Situation, Task, Action, Result).

---

## 1. Migrating from Custom Implementations to OpenClaw Community Skills

**Situation:** 
Initially, DIO was built with custom-coded modules for every feature, including generic capabilities like managing Google Calendar events, standard to-do lists, nutrition tracking, and basic memory storage. This created a significant maintenance burden and duplicated effort that already existed in the open-source ecosystem.

**Task:** 
Reduce code bloat, lower the maintenance overhead, and ensure that standard assistant capabilities were robust and up-to-date, without sacrificing the highly customized executive-function tools unique to DIO.

**Action:** 
I refactored the architecture to aggressively offload generic capabilities to OpenClaw community skills. I integrated 5 external skills (`google-workspace`, `todo`, `diet-tracker`, and `agent-brain`), while preserving and strictly isolating DIO's 10 custom tools (e.g., medication locks, recurrence engine, and jittered check-ins). 

**Result:** 
This architectural shift drastically reduced the custom codebase size and complexity. It allowed me to focus development exclusively on high-value, niche executive-function features (like the tiered recurrence engine) while relying on well-tested, community-maintained integrations for standard tasks.

---

## 2. Using Supabase (PostgreSQL) for State Management

**Situation:** 
An executive-function assistant requires complex, highly relational state management. Tracking the interdependencies between recurring tasks, inventory restock intervals, medication schedules, and daily journals requires robust data integrity and advanced querying capabilities.

**Task:** 
Select and implement a persistent storage solution that could handle a highly normalized schema, provide strong data guarantees, and allow for rapid prototyping and iteration.

**Action:** 
I chose Supabase (hosted PostgreSQL) as the primary database. I designed and deployed a normalized 16-table schema (`dio/db/supabase_schema.sql`) to strictly map out the domain logic for goals, projects, inventory, medication, and dynamic nudges. I utilized PostgreSQL's native foreign keys and constraints to ensure data integrity.

**Result:** 
The robust PostgreSQL backend eliminated data corruption issues related to concurrent agent actions. Supabase provided a seamless developer experience, making it trivial to connect both the OpenClaw agent backend and the React dashboard to the same unified source of truth.

---

## 3. Engineering a Tiered Recurrence Engine

**Situation:** 
Standard cron jobs or simple repeating tasks are often too rigid for users struggling with executive dysfunction. If a user misses a simple reminder, traditional systems either silently drop the task or spam the user relentlessly, leading to alert fatigue and task abandonment.

**Task:** 
Design a task recurrence system that is flexible, proactive, and capable of adapting to the user's actual behavior rather than rigid time schedules.

**Action:** 
I engineered a custom recurrence engine in Node.js (`dio/src/tools/recurrence.ts`) featuring a tiered auto-apply and rollback logic. Instead of just firing a reminder, the engine uses a jittered scheduling system to trigger proactive, randomly-timed check-ins. If a task isn't completed, it intelligently escalates or nudges based on context, rather than just repeating a dumb alarm.

**Result:** 
This created a much more empathetic and effective assistant. The jittered check-ins feel more natural, and the tiered rollback logic prevents the system from overwhelming the user when they fall behind, directly addressing the core needs of the target audience.

---

## 4. Building a Live-Polling React/Vite Dashboard

**Situation:** 
While conversational interfaces (via Telegram and OpenClaw) are great for interacting with an agent, they are poor at providing a persistent, high-level overview of complex state (like a full daily schedule, medication adherence history, and active project goals).

**Task:** 
Build a graphical interface that provides a unified, at-a-glance view of both the agent's internal state and the external data it manages, without falling out of sync with the agent's actions.

**Action:** 
I developed a full-stack dashboard using React and Vite, backed by a lightweight Node.js server. I implemented a dynamic polling mechanism that triggers every 60 seconds. The backend not only queries the Supabase database but also programmatically invokes OpenClaw skills (like `google-workspace:list_events`) to fetch live external payloads.

**Result:** 
The dashboard serves as a reliable "single pane of glass." Because it actively polls and aggregates data from both the local database and third-party APIs via the agent's skills, the user always sees a consistent, real-time snapshot of their life, bridging the gap between chat-based AI and traditional GUI productivity apps.

---

## 5. Token Cost Optimization (v1.0.0)

**Situation:**
As DIO's capabilities expanded, the token cost per LLM invocation grew significantly. OpenClaw's architecture injects the entire tool manifest and active skill files into the context window on every turn. With 28 separate tools, verbose schema descriptions, and duplicated tool routing rules across `AGENTS.md` and `SKILL.md` files, the static context payload exceeded 10,000 tokens per call. Tool outputs (e.g., unbounded `SELECT *` database queries) further inflated dynamic token usage.

**Task:**
Optimize the token footprint without degrading DIO's capabilities or safety, aiming to reduce the static overhead and cap dynamic output.

**Action:**
I executed a comprehensive, multi-layered optimization:
- **Manifest Compression:** Consolidated 7 internal cron-invoked tools (check-ins and reasoning jobs) into 2 dispatcher tools using action parameters, reducing the tool count from 28 to 23. Shortened all tool descriptions by ~40%.
- **Context Deduplication:** Removed the redundant tool routing table from `AGENTS.md` (which duplicated information in `SKILL.md` files). Trimmed verbose tool re-listings from all 10 `SKILL.md` files, preserving only the behavioral rules. Condensed `SOUL.md`'s personality section from 12 bullets to 6.
- **Output Projection & Caps:** Replaced all `SELECT *` queries in tool implementations with explicit column projections (fetching only what the LLM actually uses) and enforced hard limits on history queries.
- **Dead Code Elimination:** Removed ~180 lines of unused functions, orphaned interfaces, and no-op wrappers, alongside legacy SQLite files.

**Result:**
The static context overhead was reduced by ~45% (saving ~4,300 tokens per call). Dynamic output sizes were strictly bounded. This dramatically lowered the daily operating cost and reduced latency per response while keeping DIO fully functional.
