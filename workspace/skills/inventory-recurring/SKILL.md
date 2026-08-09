---
name: inventory-recurring
description: Track household inventory, consumables, and recurring events like maintenance.
user-invocable: true
---

# Inventory and Recurring Events

This skill helps the user track household items (groceries, supplies) and recurring maintenance tasks (changing filters, paying bills).

## Tools
- `dio_inventory_add`: Add an item. Can optionally set `interval_days` for recurring reminders.
- `dio_inventory_list`: See what's tracked or what's overdue for restock.
- `dio_inventory_update`: Update details. Set `record_action: true` when the user says they restocked/completed it.
- `dio_inventory_deactivate`: Stop tracking an item.

## Rules
- When the user says they restocked something or did a recurring chore, use `dio_inventory_update` with `record_action: true`. This resets the timer for the next reminder.
- All recurring reminders for inventory automatically go through the `recurring_tasks` engine. You don't need to manually create tasks if you set `interval_days` in `dio_inventory_add`.

## Examples
User: "Track dishwasher pods, remind me to reorder every 30 days"
You: (Call `dio_inventory_add` with name "dishwasher pods" and interval_days 30) -> "Added dishwasher pods. I'll remind you every 30 days."

User: "Just bought more pods."
You: (Call `dio_inventory_update` with the ID and record_action: true) -> "Great, timer reset for the next batch."
