# Workflow: E-commerce · Back In Stock

> Common to every merchant: this starting point is part of the curated Explore catalog (Templates -> Explore). It is read-only in Explore; "Use this" / "Add workflow" always produces the merchant's own copy and never mutates this source.

| Field | Value |
|---|---|
| Explore id | `wf_back_in_stock` |
| Example graph id | `c_ex16` |
| Campaign name on clone | E-commerce · Back In Stock |
| Collections | Retail & E-commerce, Re-engagement |
| Tags | WhatsApp, API trigger |
| Graph size | 15 nodes, 34 edges |

## Purpose

Alert waitlisted shoppers the moment an item returns and drive them back to checkout.

## Flow at a glance

```mermaid
flowchart LR
  n1["1. Start (start)"]
  n2["2. Audience (audience)"]
  n3["3. Loyalty branch (conditional)"]
  n4["4. Voice AI alert (voiceCall)"]
  n5["5. A/B split (abSplit)"]
  n6["6. End (end)"]
  n7["7. Cart link (whatsapp)"]
  n8["8. WhatsApp back-in-stock · Scarcity (whatsapp)"]
  n9["9. WhatsApp back-in-stock · Popularity (whatsapp)"]
  n10["10. Purchase check (conditional)"]
  n11["11. Cart link (whatsapp)"]
  n12["12. Voice AI follow-up (voiceCall)"]
  n13["13. Delay · 23 hours (delay)"]
  n14["14. Purchased? (conditional)"]
  n15["15. Voice AI follow-up (voiceCall)"]
  n1 -- "next" --> n2
  n2 -- "next" --> n3
  n3 -- "Loyalty subscriber" --> n4
  n4 -- "Success" --> n7
  n7 -- "Complete order" --> n10
  n7 -- "Text Reply Received" --> n10
  n7 -- "Timeout" --> n10
  n7 -- "Failure" --> n10
  n10 -- "Purchased" --> n6
  n10 -- "Not purchased" --> n12
  n12 -- "Success" --> n6
  n3 -- "Not subscribed" --> n5
  n5 -- "Scarcity · 50%" --> n8
  n5 -- "Popularity · 50%" --> n9
  n8 -- "Buy now" --> n11
  n8 -- "Remind me" --> n11
  n8 -- "Text Reply Received" --> n11
  n8 -- "Timeout" --> n11
  n8 -- "Failure" --> n11
  n9 -- "Buy now" --> n11
  n9 -- "Text Reply Received" --> n11
  n9 -- "Timeout" --> n11
  n9 -- "Failure" --> n11
  n11 -- "Complete order" --> n13
  n11 -- "Text Reply Received" --> n13
  n11 -- "Timeout" --> n13
  n11 -- "Failure" --> n13
  n13 -- "next" --> n14
  n14 -- "Yes" --> n6
  n14 -- "No" --> n15
  n15 -- "Success" --> n6
  n3 -- "Default / else" --> n6
  n10 -- "Default / else" --> n6
  n14 -- "Default / else" --> n6
```

## Nodes in flow order

### 1. Start

- Kind: `start`

### 2. Audience

- Kind: `audience` (Audience)
- Subtitle: CSV · notify-me audience
- Source: csv
- File: audience.csv
- Primary key: customer_id
- Phone column: phone
- Columns: `customer_id`, `phone`, `first_name`, `loyalty_member`, `product_id`

### 3. Loyalty branch

- Kind: `conditional` (Loyalty)
- Subtitle: Route on loyalty_member
- Branch "Loyalty subscriber": `loyalty_member` equals true
- Branch "Not subscribed": `loyalty_member` equals false
- Default / else: anything that matches no branch
- Outputs: Loyalty subscriber, Not subscribed, Default / else

### 4. Voice AI alert

- Kind: `voiceCall` (Voice AI)
- Subtitle: Back-in-stock call
- Agent: reactivation_voice
- Input variables: `{{name}}` <- `contact.first_name`, `{{phone}}` <- `contact.phone`
- Calling window: 10:00 to 19:00 Asia/Kolkata (IST)
- Max attempts: 2
- Retry interval: 1 hour
- Outputs: Success, Failure

### 5. A/B split

- Kind: `abSplit` (A/B split)
- Subtitle: Back-in-stock · Scarcity vs Popularity
- Variants: Scarcity 50%, Popularity 50%
- Outputs: Scarcity · 50%, Popularity · 50%

### 6. End

- Kind: `end`

### 7. Cart link

- Kind: `whatsapp` (Cart link)
- Subtitle: WhatsApp · add to cart
- Template: cart_link_v1 (Marketing, TEXT)
- Mode: template
- Body variables: `{{1}}` <- `contact.first_name`
- Outputs: Complete order, Text Reply Received, Timeout, Failure

### 8. WhatsApp back-in-stock · Scarcity

- Kind: `whatsapp` (Scarcity)
- Subtitle: Variant · Scarcity angle
- Template: backinstock_scarcity_v1 (Marketing, TEXT)
- Mode: template
- Body variables: `{{1}}` <- `contact.first_name`
- Outputs: Buy now, Remind me, Text Reply Received, Timeout, Failure

### 9. WhatsApp back-in-stock · Popularity

- Kind: `whatsapp` (Popularity)
- Subtitle: Variant · Popularity angle
- Template: backinstock_popularity_v1 (Marketing, TEXT)
- Mode: template
- Body variables: `{{1}}` <- `contact.first_name`
- Outputs: Buy now, Text Reply Received, Timeout, Failure

### 10. Purchase check

- Kind: `conditional` (Purchase)
- Subtitle: Route on order_status
- Branch "Purchased": `order_status` equals placed
- Branch "Not purchased": `order_status` equals pending
- Default / else: anything that matches no branch
- Outputs: Purchased, Not purchased, Default / else

### 11. Cart link

- Kind: `whatsapp` (Cart link)
- Subtitle: WhatsApp · add to cart
- Template: cart_link_v1 (Marketing, TEXT)
- Mode: template
- Body variables: `{{1}}` <- `contact.first_name`
- Outputs: Complete order, Text Reply Received, Timeout, Failure

### 12. Voice AI follow-up

- Kind: `voiceCall` (Voice AI)
- Subtitle: Reattempt · 1 retry
- Agent: reactivation_voice
- Input variables: `{{name}}` <- `contact.first_name`, `{{phone}}` <- `contact.phone`
- Calling window: 10:00 to 19:00 Asia/Kolkata (IST)
- Max attempts: 1
- Retry interval: 1 hour
- Outputs: Success, Failure

### 13. Delay · 23 hours

- Kind: `delay` (23 hours)
- Subtitle: Wait 23 hours
- Wait: 23 hours

### 14. Purchased?

- Kind: `conditional` (Purchased?)
- Subtitle: Route on order_status
- Branch "Yes": `order_status` equals placed
- Branch "No": `order_status` equals pending
- Default / else: anything that matches no branch
- Outputs: Yes, No, Default / else

### 15. Voice AI follow-up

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
| 2. Audience | next | 3. Loyalty branch |
| 3. Loyalty branch | Loyalty subscriber | 4. Voice AI alert |
| 4. Voice AI alert | Success | 7. Cart link |
| 7. Cart link | Complete order | 10. Purchase check |
| 7. Cart link | Text Reply Received | 10. Purchase check |
| 7. Cart link | Timeout | 10. Purchase check |
| 7. Cart link | Failure | 10. Purchase check |
| 10. Purchase check | Purchased | 6. End |
| 10. Purchase check | Not purchased | 12. Voice AI follow-up |
| 12. Voice AI follow-up | Success | 6. End |
| 3. Loyalty branch | Not subscribed | 5. A/B split |
| 5. A/B split | Scarcity · 50% | 8. WhatsApp back-in-stock · Scarcity |
| 5. A/B split | Popularity · 50% | 9. WhatsApp back-in-stock · Popularity |
| 8. WhatsApp back-in-stock · Scarcity | Buy now | 11. Cart link |
| 8. WhatsApp back-in-stock · Scarcity | Remind me | 11. Cart link |
| 8. WhatsApp back-in-stock · Scarcity | Text Reply Received | 11. Cart link |
| 8. WhatsApp back-in-stock · Scarcity | Timeout | 11. Cart link |
| 8. WhatsApp back-in-stock · Scarcity | Failure | 11. Cart link |
| 9. WhatsApp back-in-stock · Popularity | Buy now | 11. Cart link |
| 9. WhatsApp back-in-stock · Popularity | Text Reply Received | 11. Cart link |
| 9. WhatsApp back-in-stock · Popularity | Timeout | 11. Cart link |
| 9. WhatsApp back-in-stock · Popularity | Failure | 11. Cart link |
| 11. Cart link | Complete order | 13. Delay · 23 hours |
| 11. Cart link | Text Reply Received | 13. Delay · 23 hours |
| 11. Cart link | Timeout | 13. Delay · 23 hours |
| 11. Cart link | Failure | 13. Delay · 23 hours |
| 13. Delay · 23 hours | next | 14. Purchased? |
| 14. Purchased? | Yes | 6. End |
| 14. Purchased? | No | 15. Voice AI follow-up |
| 15. Voice AI follow-up | Success | 6. End |
| 3. Loyalty branch | Default / else | 6. End |
| 10. Purchase check | Default / else | 6. End |
| 14. Purchased? | Default / else | 6. End |

## Channel templates used

### WhatsApp: cart_link_v1

| Field | Value |
|---|---|
| Template name | `cart_link_v1` |
| Category | Marketing |
| Language | en |
| Header format | TEXT |

Body (max 1,024 characters; must not start or end with a variable):
```text
Hi {{1}}, your cart is ready. Complete your order in a tap and we'll get it on its way.
```

Footer (max 60 characters, no variables):
```text
Reply STOP to opt out
```

Buttons:

| # | Type | Text | Value | Click tracking |
|---|---|---|---|---|
| 1 | URL | Complete order | - | On |

Variables: `{{1}}` (positional; a sample value per variable is required for Meta review).

### WhatsApp: backinstock_scarcity_v1

| Field | Value |
|---|---|
| Template name | `backinstock_scarcity_v1` |
| Category | Marketing |
| Language | en |
| Header format | TEXT |

Body (max 1,024 characters; must not start or end with a variable):
```text
{{1}}, the {{2}} you wanted is back — but only {{3}} left. Buy now before it sells out again.
```

Footer (max 60 characters, no variables):
```text
Reply STOP to opt out
```

Buttons:

| # | Type | Text | Value | Click tracking |
|---|---|---|---|---|
| 1 | URL | Buy now | - | On |
| 2 | Quick Reply | Remind me | - | - |

Variables: `{{1}}`, `{{2}}`, `{{3}}` (positional; a sample value per variable is required for Meta review).

### WhatsApp: backinstock_popularity_v1

| Field | Value |
|---|---|
| Template name | `backinstock_popularity_v1` |
| Category | Marketing |
| Language | en |
| Header format | TEXT |

Body (max 1,024 characters; must not start or end with a variable):
```text
Great news {{1}}! The popular {{2}} is back in stock. Thousands grabbed it last time — get yours now.
```

Footer (max 60 characters, no variables):
```text
Reply STOP to opt out
```

Buttons:

| # | Type | Text | Value | Click tracking |
|---|---|---|---|---|
| 1 | URL | Buy now | - | On |

Variables: `{{1}}`, `{{2}}` (positional; a sample value per variable is required for Meta review).

## Agents used

- `reactivation_voice`

## Build notes

- Read-only catalog graph, shipped with the platform. "Add workflow" clones it into a new journey in Draft status (same nodes, edges, configs and outputs) and opens the Journeys builder on it. The source graph is never mutated.
- Every channel template referenced must exist in the shared template stores (WhatsApp templates are WABA-scoped and Approved-only in the WhatsApp node).
- Node outputs are derived, not hand-authored: WhatsApp branches come from branchable template buttons plus reply / timeout; RCS from every button plus delivered / failed / timeout.
