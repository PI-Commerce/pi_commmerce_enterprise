# Workflow: Retail · Seasonal Sale

> Common to every merchant: this starting point is part of the curated Explore catalog (Templates -> Explore). It is read-only in Explore; "Use this" / "Add workflow" always produces the merchant's own copy and never mutates this source.

| Field | Value |
|---|---|
| Explore id | `wf_seasonal_sale` |
| Example graph id | `c_ex11` |
| Campaign name on clone | Retail · Seasonal Sale |
| Collections | Marketing & Growth |
| Tags | WhatsApp, A/B split, offer |
| Graph size | 17 nodes, 40 edges |

## Purpose

Blast a festive promotion to a segmented audience and track conversions per variant.

## Flow at a glance

```mermaid
flowchart LR
  n1["1. Start (start)"]
  n2["2. Audience (audience)"]
  n3["3. VIP branch (conditional)"]
  n4["4. Voice AI early access (voiceCall)"]
  n5["5. A/B split (abSplit)"]
  n6["6. End (end)"]
  n7["7. Sale link (whatsapp)"]
  n8["8. WhatsApp sale announcement · Trends (whatsapp)"]
  n9["9. WhatsApp sale announcement · Limited period (whatsapp)"]
  n10["10. Purchase check (conditional)"]
  n11["11. Delay · 23 hours (delay)"]
  n12["12. Voice AI follow-up (voiceCall)"]
  n13["13. Clicked? (conditional)"]
  n14["14. Sale link (whatsapp)"]
  n15["15. WhatsApp reminder message (whatsapp)"]
  n16["16. Purchase check (conditional)"]
  n17["17. Voice AI follow-up (voiceCall)"]
  n1 -- "next" --> n2
  n2 -- "next" --> n3
  n3 -- "VIP" --> n4
  n4 -- "Success" --> n7
  n7 -- "Shop the sale" --> n10
  n7 -- "Text Reply Received" --> n10
  n7 -- "Timeout" --> n10
  n7 -- "Failure" --> n10
  n10 -- "Purchased" --> n6
  n10 -- "Not purchased" --> n12
  n12 -- "Success" --> n6
  n3 -- "Regular" --> n5
  n5 -- "Trends · 50%" --> n8
  n5 -- "Limited period · 50%" --> n9
  n8 -- "Shop now" --> n11
  n8 -- "Just browsing" --> n11
  n8 -- "Text Reply Received" --> n11
  n8 -- "Timeout" --> n11
  n8 -- "Failure" --> n11
  n9 -- "Shop now" --> n11
  n9 -- "Text Reply Received" --> n11
  n9 -- "Timeout" --> n11
  n9 -- "Failure" --> n11
  n11 -- "next" --> n13
  n13 -- "Yes" --> n14
  n14 -- "Shop the sale" --> n16
  n14 -- "Text Reply Received" --> n16
  n14 -- "Timeout" --> n16
  n14 -- "Failure" --> n16
  n16 -- "Purchased" --> n6
  n16 -- "Not purchased" --> n17
  n17 -- "Success" --> n6
  n13 -- "No" --> n15
  n15 -- "Text Reply Received" --> n6
  n15 -- "Timeout" --> n6
  n15 -- "Failure" --> n6
  n3 -- "Default / else" --> n6
  n10 -- "Default / else" --> n6
  n13 -- "Default / else" --> n6
  n16 -- "Default / else" --> n6
```

## Nodes in flow order

### 1. Start

- Kind: `start`

### 2. Audience

- Kind: `audience` (Audience)
- Subtitle: CSV · eligible customers
- Source: csv
- File: audience.csv
- Primary key: customer_id
- Phone column: phone
- Columns: `customer_id`, `phone`, `first_name`, `is_vip`, `fav_category`

### 3. VIP branch

- Kind: `conditional` (VIP branch)
- Subtitle: Route on is_vip
- Branch "VIP": `is_vip` equals true
- Branch "Regular": `is_vip` equals false
- Default / else: anything that matches no branch
- Outputs: VIP, Regular, Default / else

### 4. Voice AI early access

- Kind: `voiceCall` (Voice AI)
- Subtitle: Early access call
- Agent: reactivation_voice
- Input variables: `{{name}}` <- `contact.first_name`, `{{phone}}` <- `contact.phone`
- Calling window: 10:00 to 19:00 Asia/Kolkata (IST)
- Max attempts: 2
- Retry interval: 1 hour
- Outputs: Success, Failure

### 5. A/B split

- Kind: `abSplit` (A/B split)
- Subtitle: Sale announcement · Trends vs Limited period
- Variants: Trends 50%, Limited period 50%
- Outputs: Trends · 50%, Limited period · 50%

### 6. End

- Kind: `end`

### 7. Sale link

- Kind: `whatsapp` (Sale link)
- Subtitle: WhatsApp · shop the sale
- Template: sale_link_v1 (Marketing, TEXT)
- Mode: template
- Body variables: `{{1}}` <- `contact.first_name`
- Outputs: Shop the sale, Text Reply Received, Timeout, Failure

### 8. WhatsApp sale announcement · Trends

- Kind: `whatsapp` (Trends)
- Subtitle: Variant · Trends angle
- Template: seasonal_trends_v1 (Marketing, TEXT)
- Mode: template
- Body variables: `{{1}}` <- `contact.first_name`
- Outputs: Shop now, Just browsing, Text Reply Received, Timeout, Failure

### 9. WhatsApp sale announcement · Limited period

- Kind: `whatsapp` (Limited)
- Subtitle: Variant · Limited period angle
- Template: seasonal_limited_v1 (Marketing, TEXT)
- Mode: template
- Body variables: `{{1}}` <- `contact.first_name`
- Outputs: Shop now, Text Reply Received, Timeout, Failure

### 10. Purchase check

- Kind: `conditional` (Purchase)
- Subtitle: Route on order_status
- Branch "Purchased": `order_status` equals placed
- Branch "Not purchased": `order_status` equals pending
- Default / else: anything that matches no branch
- Outputs: Purchased, Not purchased, Default / else

### 11. Delay · 23 hours

- Kind: `delay` (23 hours)
- Subtitle: Wait 23 hours
- Wait: 23 hours

### 12. Voice AI follow-up

- Kind: `voiceCall` (Voice AI)
- Subtitle: Reattempt · 1 retry
- Agent: reactivation_voice
- Input variables: `{{name}}` <- `contact.first_name`, `{{phone}}` <- `contact.phone`
- Calling window: 10:00 to 19:00 Asia/Kolkata (IST)
- Max attempts: 1
- Retry interval: 1 hour
- Outputs: Success, Failure

### 13. Clicked?

- Kind: `conditional` (Clicked?)
- Subtitle: Route on link_clicked
- Branch "Yes": `link_clicked` equals true
- Branch "No": `link_clicked` equals false
- Default / else: anything that matches no branch
- Outputs: Yes, No, Default / else

### 14. Sale link

- Kind: `whatsapp` (Sale link)
- Subtitle: WhatsApp · shop the sale
- Template: sale_link_v1 (Marketing, TEXT)
- Mode: template
- Body variables: `{{1}}` <- `contact.first_name`
- Outputs: Shop the sale, Text Reply Received, Timeout, Failure

### 15. WhatsApp reminder message

- Kind: `whatsapp` (WhatsApp)
- Subtitle: WhatsApp · last chance
- Template: sale_reminder_v1 (Marketing, TEXT)
- Mode: template
- Body variables: `{{1}}` <- `contact.first_name`
- Outputs: Text Reply Received, Timeout, Failure

### 16. Purchase check

- Kind: `conditional` (Purchase)
- Subtitle: Route on order_status
- Branch "Purchased": `order_status` equals placed
- Branch "Not purchased": `order_status` equals pending
- Default / else: anything that matches no branch
- Outputs: Purchased, Not purchased, Default / else

### 17. Voice AI follow-up

- Kind: `voiceCall` (Voice AI)
- Subtitle: Reattempt · 1 retry
- Agent: reactivation_voice
- Input variables: `{{name}}` <- `contact.first_name`, `{{phone}}` <- `contact.phone`
- Calling window: 10:00 to 19:00 Asia/Kolkata (IST)
- Max attempts: 1
- Retry interval: 1 hour
- Outputs: Success, Failure

## Edges

| From | Branch / output | To |
|---|---|---|
| 1. Start | next | 2. Audience |
| 2. Audience | next | 3. VIP branch |
| 3. VIP branch | VIP | 4. Voice AI early access |
| 4. Voice AI early access | Success | 7. Sale link |
| 7. Sale link | Shop the sale | 10. Purchase check |
| 7. Sale link | Text Reply Received | 10. Purchase check |
| 7. Sale link | Timeout | 10. Purchase check |
| 7. Sale link | Failure | 10. Purchase check |
| 10. Purchase check | Purchased | 6. End |
| 10. Purchase check | Not purchased | 12. Voice AI follow-up |
| 12. Voice AI follow-up | Success | 6. End |
| 3. VIP branch | Regular | 5. A/B split |
| 5. A/B split | Trends · 50% | 8. WhatsApp sale announcement · Trends |
| 5. A/B split | Limited period · 50% | 9. WhatsApp sale announcement · Limited period |
| 8. WhatsApp sale announcement · Trends | Shop now | 11. Delay · 23 hours |
| 8. WhatsApp sale announcement · Trends | Just browsing | 11. Delay · 23 hours |
| 8. WhatsApp sale announcement · Trends | Text Reply Received | 11. Delay · 23 hours |
| 8. WhatsApp sale announcement · Trends | Timeout | 11. Delay · 23 hours |
| 8. WhatsApp sale announcement · Trends | Failure | 11. Delay · 23 hours |
| 9. WhatsApp sale announcement · Limited period | Shop now | 11. Delay · 23 hours |
| 9. WhatsApp sale announcement · Limited period | Text Reply Received | 11. Delay · 23 hours |
| 9. WhatsApp sale announcement · Limited period | Timeout | 11. Delay · 23 hours |
| 9. WhatsApp sale announcement · Limited period | Failure | 11. Delay · 23 hours |
| 11. Delay · 23 hours | next | 13. Clicked? |
| 13. Clicked? | Yes | 14. Sale link |
| 14. Sale link | Shop the sale | 16. Purchase check |
| 14. Sale link | Text Reply Received | 16. Purchase check |
| 14. Sale link | Timeout | 16. Purchase check |
| 14. Sale link | Failure | 16. Purchase check |
| 16. Purchase check | Purchased | 6. End |
| 16. Purchase check | Not purchased | 17. Voice AI follow-up |
| 17. Voice AI follow-up | Success | 6. End |
| 13. Clicked? | No | 15. WhatsApp reminder message |
| 15. WhatsApp reminder message | Text Reply Received | 6. End |
| 15. WhatsApp reminder message | Timeout | 6. End |
| 15. WhatsApp reminder message | Failure | 6. End |
| 3. VIP branch | Default / else | 6. End |
| 10. Purchase check | Default / else | 6. End |
| 13. Clicked? | Default / else | 6. End |
| 16. Purchase check | Default / else | 6. End |

## Channel templates used

### WhatsApp: sale_link_v1

| Field | Value |
|---|---|
| Template name | `sale_link_v1` |
| Category | Marketing |
| Language | en |
| Header format | TEXT |

Body (max 1,024 characters; must not start or end with a variable):
```text
Hi {{1}}, our {{2}} sale is live with up to {{3}}% off. Shop the best deals now.
```

Footer (max 60 characters, no variables):
```text
T&C apply
```

Buttons:

| # | Type | Text | Value | Click tracking |
|---|---|---|---|---|
| 1 | URL | Shop the sale | - | On |

Variables: `{{1}}`, `{{2}}`, `{{3}}` (positional; a sample value per variable is required for Meta review).

### WhatsApp: seasonal_trends_v1

| Field | Value |
|---|---|
| Template name | `seasonal_trends_v1` |
| Category | Marketing |
| Language | en |
| Header format | TEXT |

Body (max 1,024 characters; must not start or end with a variable):
```text
{{1}}, this season's top picks are here. Explore the trends everyone's shopping.
```

Footer (max 60 characters, no variables):
```text
T&C apply
```

Buttons:

| # | Type | Text | Value | Click tracking |
|---|---|---|---|---|
| 1 | URL | Shop now | - | On |
| 2 | Quick Reply | Just browsing | - | - |

Variables: `{{1}}` (positional; a sample value per variable is required for Meta review).

### WhatsApp: seasonal_limited_v1

| Field | Value |
|---|---|
| Template name | `seasonal_limited_v1` |
| Category | Marketing |
| Language | en |
| Header format | TEXT |

Body (max 1,024 characters; must not start or end with a variable):
```text
{{1}}, our {{2}} edit is limited and selling fast. Grab yours before it's gone on {{3}}.
```

Footer (max 60 characters, no variables):
```text
T&C apply
```

Buttons:

| # | Type | Text | Value | Click tracking |
|---|---|---|---|---|
| 1 | URL | Shop now | - | On |

Variables: `{{1}}`, `{{2}}`, `{{3}}` (positional; a sample value per variable is required for Meta review).

### WhatsApp: sale_reminder_v1

| Field | Value |
|---|---|
| Template name | `sale_reminder_v1` |
| Category | Marketing |
| Language | en |
| Header format | TEXT |

Body (max 1,024 characters; must not start or end with a variable):
```text
Hi {{1}}, our {{2}} sale ends tonight. Don't miss your chance to save on the items you've been eyeing.
```

Variables: `{{1}}`, `{{2}}` (positional; a sample value per variable is required for Meta review).

## Agents used

- `reactivation_voice`

## Build notes

- Read-only catalog graph, shipped with the platform. "Add workflow" clones it into a new journey in Draft status (same nodes, edges, configs and outputs) and opens the Journeys builder on it. The source graph is never mutated.
- Every channel template referenced must exist in the shared template stores (WhatsApp templates are WABA-scoped and Approved-only in the WhatsApp node).
- Node outputs are derived, not hand-authored: WhatsApp branches come from branchable template buttons plus reply / timeout; RCS from every button plus delivered / failed / timeout.
