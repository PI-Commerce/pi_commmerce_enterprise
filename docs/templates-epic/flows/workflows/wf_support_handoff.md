# Workflow: Support · WhatsApp with human handoff

> Common to every merchant: this starting point is part of the curated Explore catalog (Templates -> Explore). It is read-only in Explore; "Use this" / "Add workflow" always produces the merchant's own copy and never mutates this source.

| Field | Value |
|---|---|
| Explore id | `wf_support_handoff` |
| Example graph id | `c_ex20` |
| Campaign name on clone | Support · WhatsApp with human handoff |
| Collections | Customer Support |
| Tags | AI chat, human escalation, WhatsApp |
| Graph size | 6 nodes, 9 edges |

## Purpose

AI chat handles the conversation and escalates cleanly to a human when it can't resolve.

## Flow at a glance

```mermaid
flowchart LR
  n1["1. Start (start)"]
  n2["2. Audience (audience)"]
  n3["3. WhatsApp support triage (whatsapp)"]
  n4["4. Resolvable? (conditional)"]
  n5["5. End (end)"]
  n6["6. Human Escalation (needsReview)"]
  n1 -- "next" --> n2
  n2 -- "next" --> n3
  n3 -- "Text Reply Received" --> n4
  n3 -- "Timeout" --> n4
  n3 -- "Failure" --> n4
  n4 -- "Resolved by bot" --> n5
  n4 -- "Needs a human" --> n6
  n6 -- "next" --> n5
  n4 -- "Default / else" --> n5
```

## Nodes in flow order

### 1. Start

- Kind: `start`

### 2. Audience

- Kind: `audience` (Audience)
- Subtitle: CSV · support inbound
- Source: csv
- File: audience.csv
- Primary key: customer_id
- Phone column: phone
- Columns: `customer_id`, `phone`, `first_name`, `intent`, `issue_summary`

### 3. WhatsApp support triage

- Kind: `whatsapp` (WhatsApp)
- Subtitle: WhatsApp · greet + ask
- Template: support_triage_v1
- Mode: template
- Body variables: `{{1}}` <- `contact.first_name`
- Outputs: Text Reply Received, Timeout, Failure

### 4. Resolvable?

- Kind: `conditional` (Resolvable?)
- Subtitle: Route on waSupport.reply
- Branch "Resolved by bot": `waSupport.reply` equals resolved
- Branch "Needs a human": `waSupport.reply` equals escalate
- Default / else: anything that matches no branch
- Outputs: Resolved by bot, Needs a human, Default / else

### 5. End

- Kind: `end`

### 6. Human Escalation

- Kind: `needsReview` (Human)
- Subtitle: Support L2 queue

## Edges

| From | Branch / output | To |
|---|---|---|
| 1. Start | next | 2. Audience |
| 2. Audience | next | 3. WhatsApp support triage |
| 3. WhatsApp support triage | Text Reply Received | 4. Resolvable? |
| 3. WhatsApp support triage | Timeout | 4. Resolvable? |
| 3. WhatsApp support triage | Failure | 4. Resolvable? |
| 4. Resolvable? | Resolved by bot | 5. End |
| 4. Resolvable? | Needs a human | 6. Human Escalation |
| 6. Human Escalation | next | 5. End |
| 4. Resolvable? | Default / else | 5. End |

## Channel templates used

## Build notes

- Read-only catalog graph, shipped with the platform. "Add workflow" clones it into a new journey in Draft status (same nodes, edges, configs and outputs) and opens the Journeys builder on it. The source graph is never mutated.
- Every channel template referenced must exist in the shared template stores (WhatsApp templates are WABA-scoped and Approved-only in the WhatsApp node).
- Node outputs are derived, not hand-authored: WhatsApp branches come from branchable template buttons plus reply / timeout; RCS from every button plus delivered / failed / timeout.
