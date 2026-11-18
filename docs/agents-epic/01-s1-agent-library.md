## S1 - Agent library: list, search, filter, and lifecycle actions

### Summary

```
Agents list: search, type/status filters, and per-agent clone/activate/test/edit
```

### Description

```markdown
## Story

As a merchant operator, I want a single Agents list where I can find any voice or
chat agent, see its status and type at a glance, and act on it (open, test, edit,
clone, activate/deactivate), so that I can manage a growing library of agents
without digging through campaigns.

## Context

The Agents area opens on a list of every agent in the workspace. This is the hub
from which an agent is opened, tested, cloned, or created. It replaces the older
model where agent logic was buried inside campaign nodes. It is shared by both
voice and chat agents.

## How it works today (prototype)

- The list renders as a table with columns: Agent name (with its monospace id
  underneath), Type, Status, Last updated, and a row actions menu.
- Clicking an agent name opens it at `/agents/{id}`.
- A search box filters the list by name, case-insensitive, as you type.
- A Type filter offers: All types, Chat, Voice.
- A Status filter offers: All statuses, Active, Inactive. "Active" maps to
  `status === "live"`; everything else is "Inactive".
- A "New agent" button opens the create modal (step 1 chooses voice or chat, then
  hands off to S2 for voice or S3 for chat).

## Requirements

R1 - List table. Show all agents in a table with columns: Agent name (name plus
the agent id shown in monospace beneath), Type (icon plus "Voice" or "Chat"),
Status, Last updated (relative label such as "2 days ago" / "Just now"), and a
row actions menu. Clicking the name navigates to `/agents/{id}`.

R2 - Search. A search field with placeholder "Search agents..." filters rows by
name, case-insensitive, live on every keystroke. An empty query shows all rows.

R3 - Type filter. A dropdown with options "All types", "Chat", "Voice" that
filters the list by agent type. Default is "All types".

R4 - Status filter. A dropdown with options "All statuses", "Active", "Inactive".
"Active" shows agents whose status is `live`; "Inactive" shows paused/archived.
Default is "All statuses". Type and Status filters combine with search (AND).

R5 - Status tag. Each row shows a status tag: "Active" (green, with a pulsing
dot) when the agent is live, or "Inactive" (muted, static dot) otherwise.

R6 - Type badge. Each row shows a type badge: a phone icon with "Voice" for voice
agents, or a chat icon with "Chat" for chat agents.

R7 - Row actions menu. A per-row three-dot menu with:
  - "Test agent" - opens the agent at `/agents/{id}?test=true` (voice test in S2,
    chat test in S3).
  - "Edit" - opens the agent at `/agents/{id}?edit=true`.
  - "Clone" - duplicates the agent; the copy is inserted directly beneath the
    source row, its status set to `draft` and Last updated set to "Just now"; a
    toast "Agent cloned" with the new name is shown.
  - A separator, then "Activate" / "Deactivate" - toggles status between `live`
    and `paused`; disabled when the agent is archived; shows a toast "Agent
    activated" or "Agent deactivated".

R8 - New agent entry. A "New agent" button opens the create modal. Step 1 chooses
the agent type (voice or chat); the type-specific create flow then continues in S2
(voice) or S3 (chat).

## Out of scope

- Multi-select / bulk actions on the list.
- Sorting by column header.
- Pagination (the prototype shows the full list).
- Hard delete of an agent (not offered in the menu).

## Acceptance criteria

AC1 - Given the Agents list, when it loads, then every agent appears as a row
with name, id, type badge, status tag, and last-updated label.

AC2 - Given the search box, when I type part of an agent name, then only rows
whose name contains that text (case-insensitive) remain, updating on each
keystroke; clearing the box restores all rows.

AC3 - Given the Type filter set to "Voice", when applied, then only voice agents
show; set to "Chat" shows only chat agents; "All types" shows both.

AC4 - Given the Status filter set to "Active", when applied, then only agents
with status `live` show; "Inactive" shows paused and archived agents.

AC5 - Given search and both filters are set, when combined, then rows must match
all three conditions to appear.

AC6 - Given a row's actions menu, when I click "Clone", then a new draft copy
appears directly beneath the source row with status "draft" and last-updated
"Just now", and a toast confirms the clone.

AC7 - Given a live agent, when I click "Deactivate", then its status tag becomes
"Inactive" and a toast confirms; clicking "Activate" on a paused agent reverses
it. The action is disabled for archived agents.

AC8 - Given a row, when I click "Test agent" / "Edit", then the agent opens at
`/agents/{id}` with `test=true` / `edit=true` respectively.

AC9 - Given the list, when I click an agent name, then the agent opens at
`/agents/{id}`.
```

---

