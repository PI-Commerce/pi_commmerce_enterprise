# Workflow: Voice-led win-back

> Common to every merchant: this starting point is part of the curated Explore catalog (Templates -> Explore). It is read-only in Explore; "Use this" / "Add workflow" always produces the merchant's own copy and never mutates this source.

| Field | Value |
|---|---|
| Explore id | `wf_voice_winback` |
| Example graph id | `c_ex2` |
| Campaign name on clone | Voice-led win-back |
| Collections | Re-engagement |
| Tags | voice agent, conditional |
| Graph size | 12 nodes, 22 edges |

## Purpose

A conversational voice agent calls lapsed customers and routes interested ones onward.

## Flow at a glance

```mermaid
flowchart LR
  n1["1. Start (start)"]
  n2["2. Audience (audience)"]
  n3["3. Voice AI win-back call (voiceCall)"]
  n4["4. Outcome routing (conditional)"]
  n5["5. Chat AI · order assist (whatsapp)"]
  n6["6. Delay · to callback (delay)"]
  n7["7. Chat AI · soft offer (whatsapp)"]
  n8["8. Chat AI · async (whatsapp)"]
  n9["9. End (end)"]
  n10["10. Delay · 2 days (delay)"]
  n11["11. Voice AI callback (voiceCall)"]
  n12["12. Chat AI · reminder (whatsapp)"]
  n1 -- "next" --> n2
  n2 -- "next" --> n3
  n3 -- "Success" --> n4
  n4 -- "Interested" --> n5
  n4 -- "Callback" --> n6
  n4 -- "Not interested" --> n7
  n4 -- "No connect" --> n8
  n4 -- "Wrong number" --> n9
  n5 -- "Pay now" --> n9
  n5 -- "Timeout" --> n10
  n5 -- "Text Reply Received" --> n9
  n5 -- "Remind me later" --> n10
  n10 -- "next" --> n12
  n12 -- "Text Reply Received" --> n9
  n12 -- "Timeout" --> n9
  n6 -- "next" --> n11
  n11 -- "Success" --> n9
  n7 -- "Text Reply Received" --> n9
  n7 -- "Timeout" --> n9
  n8 -- "Text Reply Received" --> n9
  n8 -- "Timeout" --> n9
  n4 -- "Default / else" --> n9
```

## Nodes in flow order

### 1. Start

- Kind: `start`

### 2. Audience

- Kind: `audience` (Audience)
- Subtitle: Runtime API · JSON payload
- Source: api
- Payload fields: `customer_id`, `phone`, `first_name`, `avg_basket_value`, `weeks_inactive`, `last_item`, `reorder_url`, `preferred_lang`

### 3. Voice AI win-back call

- Kind: `voiceCall` (Voice AI)
- Subtitle: Call window 10:00 - 19:00 IST
- Agent: winback_voice
- Input variables: `{{name}}` <- `contact.first_name`, `{{phone}}` <- `contact.phone`
- Calling window: 10:00 to 19:00 Asia/Kolkata (IST)
- Max attempts: 2
- Retry interval: 1 hour
- Outputs: Success, Failure

### 4. Outcome routing

- Kind: `conditional` (Outcome)
- Subtitle: Route on call_disposition
- Branch "Interested": `call_disposition` equals interested
- Branch "Callback": `call_disposition` equals callback
- Branch "Not interested": `call_disposition` equals not_interested
- Branch "No connect": `call_disposition` equals no_connect
- Branch "Wrong number": `call_disposition` equals wrong_number
- Default / else: anything that matches no branch
- Outputs: Interested, Callback, Not interested, No connect, Wrong number, Default / else

### 5. Chat AI · order assist

- Kind: `whatsapp` (order assist)
- Subtitle: WhatsApp · interested path
- Template: payment_reminder (Utility, TEXT)
- Mode: template
- Body variables: `{{1}}` <- `contact.first_name`, `{{2}}` <- `last_item`
- Outputs: Pay now, Remind me later, Text Reply Received, Timeout

### 6. Delay · to callback

- Kind: `delay` (to callback)
- Subtitle: Wait until callback_at
- Mode: variable

### 7. Chat AI · soft offer

- Kind: `whatsapp` (soft offer)
- Subtitle: WhatsApp · not-interested path
- Template: winback_v2 · Marketing
- Mode: template
- Body variables: `{{1}}` <- `contact.first_name`
- Outputs: Text Reply Received, Timeout, Failure

### 8. Chat AI · async

- Kind: `whatsapp` (async)
- Subtitle: WhatsApp · no-connect path
- Template: onboarding_v1 · Utility
- Mode: template
- Body variables: `{{1}}` <- `contact.first_name`, `{{2}}` <- `last_item`
- Outputs: Text Reply Received, Timeout, Failure

### 9. End

- Kind: `end`

### 10. Delay · 2 days

- Kind: `delay` (2 days)
- Subtitle: Wait 2 days
- Wait: 2 days

### 11. Voice AI callback

- Kind: `voiceCall` (Voice AI)
- Subtitle: Retry 1× · scheduled callback
- Agent: reactivation_voice
- Input variables: `{{name}}` <- `contact.first_name`, `{{phone}}` <- `contact.phone`
- Calling window: 10:00 to 19:00 Asia/Kolkata (IST)
- Max attempts: 1
- Retry interval: 1 hour
- Outputs: Success, Failure

### 12. Chat AI · reminder

- Kind: `whatsapp` (reminder)
- Subtitle: WhatsApp · reorder reminder
- Template: reorder_v1 · Marketing
- Mode: template
- Body variables: `{{1}}` <- `contact.first_name`, `{{2}}` <- `last_item`, `{{3}}` <- `reorder_url`
- Outputs: Text Reply Received, Timeout, Failure

## Edges

| From | Branch / output | To |
|---|---|---|
| 1. Start | next | 2. Audience |
| 2. Audience | next | 3. Voice AI win-back call |
| 3. Voice AI win-back call | Success | 4. Outcome routing |
| 4. Outcome routing | Interested | 5. Chat AI · order assist |
| 4. Outcome routing | Callback | 6. Delay · to callback |
| 4. Outcome routing | Not interested | 7. Chat AI · soft offer |
| 4. Outcome routing | No connect | 8. Chat AI · async |
| 4. Outcome routing | Wrong number | 9. End |
| 5. Chat AI · order assist | Pay now | 9. End |
| 5. Chat AI · order assist | Timeout | 10. Delay · 2 days |
| 5. Chat AI · order assist | Text Reply Received | 9. End |
| 5. Chat AI · order assist | Remind me later | 10. Delay · 2 days |
| 10. Delay · 2 days | next | 12. Chat AI · reminder |
| 12. Chat AI · reminder | Text Reply Received | 9. End |
| 12. Chat AI · reminder | Timeout | 9. End |
| 6. Delay · to callback | next | 11. Voice AI callback |
| 11. Voice AI callback | Success | 9. End |
| 7. Chat AI · soft offer | Text Reply Received | 9. End |
| 7. Chat AI · soft offer | Timeout | 9. End |
| 8. Chat AI · async | Text Reply Received | 9. End |
| 8. Chat AI · async | Timeout | 9. End |
| 4. Outcome routing | Default / else | 9. End |

## Channel templates used

### WhatsApp: payment_reminder

| Field | Value |
|---|---|
| Template name | `payment_reminder` |
| Category | Utility |
| Language | en |
| Header format | TEXT |

Body (max 1,024 characters; must not start or end with a variable):
```text
Hi {{1}}, a payment of ₹{{2}} for {{3}} is due on {{4}}. Pay now to avoid late fees.
```

Footer (max 60 characters, no variables):
```text
Paytm
```

Buttons:

| # | Type | Text | Value | Click tracking |
|---|---|---|---|---|
| 1 | URL | Pay now | - | On |
| 2 | Quick Reply | Remind me later | - | - |

Variables: `{{1}}`, `{{2}}`, `{{3}}`, `{{4}}` (positional; a sample value per variable is required for Meta review).

## Agents used

- `winback_voice`
- `reactivation_voice`

## Build notes

- Read-only catalog graph, shipped with the platform. "Add workflow" clones it into a new journey in Draft status (same nodes, edges, configs and outputs) and opens the Journeys builder on it. The source graph is never mutated.
- Every channel template referenced must exist in the shared template stores (WhatsApp templates are WABA-scoped and Approved-only in the WhatsApp node).
- Node outputs are derived, not hand-authored: WhatsApp branches come from branchable template buttons plus reply / timeout; RCS from every button plus delivered / failed / timeout.
