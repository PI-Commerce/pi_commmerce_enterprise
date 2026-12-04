# Workflow: Retail · Winback

> Common to every merchant: this starting point is part of the curated Explore catalog (Templates -> Explore). It is read-only in Explore; "Use this" / "Add workflow" always produces the merchant's own copy and never mutates this source.

| Field | Value |
|---|---|
| Explore id | `wf_winback` |
| Example graph id | `c_ex9` |
| Campaign name on clone | Retail · Winback |
| Collections | Re-engagement, Retail & E-commerce |
| Tags | WhatsApp, delay, offer |
| Graph size | 16 nodes, 37 edges |

## Purpose

Re-engage dormant shoppers with an escalating win-back offer across channels.

## Flow at a glance

```mermaid
flowchart LR
  n1["1. Start (start)"]
  n2["2. Audience (audience)"]
  n3["3. CLTV branch (conditional)"]
  n4["4. Voice AI winback call (voiceCall)"]
  n5["5. A/B split (abSplit)"]
  n6["6. End (end)"]
  n7["7. Purchase link (whatsapp)"]
  n8["8. WhatsApp winback offer · Cashback (whatsapp)"]
  n9["9. WhatsApp winback offer · Discount (whatsapp)"]
  n10["10. Purchase check (conditional)"]
  n11["11. Purchase link (whatsapp)"]
  n12["12. Voice AI follow-up (voiceCall)"]
  n13["13. Delay · 23 hours (delay)"]
  n14["14. Purchased? (conditional)"]
  n15["15. SMS winback offer (sms)"]
  n16["16. Voice AI follow-up (voiceCall)"]
  n1 -- "next" --> n2
  n2 -- "next" --> n3
  n3 -- "High CLTV" --> n4
  n4 -- "Success" --> n7
  n7 -- "Buy now" --> n10
  n7 -- "Text Reply Received" --> n10
  n7 -- "Timeout" --> n10
  n7 -- "Failure" --> n10
  n10 -- "Purchased" --> n6
  n10 -- "Not purchased" --> n12
  n12 -- "Success" --> n6
  n3 -- "Medium / low" --> n5
  n5 -- "Cashback · 50%" --> n8
  n5 -- "Discount · 50%" --> n9
  n8 -- "Claim cashback" --> n11
  n8 -- "No thanks" --> n11
  n8 -- "Text Reply Received" --> n11
  n8 -- "Timeout" --> n11
  n8 -- "Failure" --> n11
  n9 -- "Shop now" --> n11
  n9 -- "Text Reply Received" --> n11
  n9 -- "Timeout" --> n11
  n9 -- "Failure" --> n11
  n11 -- "Buy now" --> n13
  n11 -- "Text Reply Received" --> n13
  n11 -- "Timeout" --> n13
  n11 -- "Failure" --> n13
  n13 -- "next" --> n14
  n14 -- "Yes" --> n6
  n14 -- "No" --> n15
  n15 -- "Delivered" --> n6
  n15 -- "Failed" --> n16
  n15 -- "Timeout" --> n16
  n16 -- "Success" --> n6
  n3 -- "Default / else" --> n6
  n10 -- "Default / else" --> n6
  n14 -- "Default / else" --> n6
```

## Nodes in flow order

### 1. Start

- Kind: `start`

### 2. Audience

- Kind: `audience` (Audience)
- Subtitle: CSV · lapsed customers
- Source: csv
- File: audience.csv
- Primary key: customer_id
- Phone column: phone
- Columns: `customer_id`, `phone`, `first_name`, `cltv`, `last_order_days`

### 3. CLTV branch

- Kind: `conditional` (CLTV branch)
- Subtitle: Route on cltv
- Branch "High CLTV": `cltv` equals high
- Branch "Medium / low": `cltv` equals medium_low
- Default / else: anything that matches no branch
- Outputs: High CLTV, Medium / low, Default / else

### 4. Voice AI winback call

- Kind: `voiceCall` (Voice AI)
- Subtitle: Winback call
- Agent: reactivation_voice
- Input variables: `{{name}}` <- `contact.first_name`, `{{phone}}` <- `contact.phone`
- Calling window: 10:00 to 19:00 Asia/Kolkata (IST)
- Max attempts: 2
- Retry interval: 1 hour
- Outputs: Success, Failure

### 5. A/B split

- Kind: `abSplit` (A/B split)
- Subtitle: Winback offer · Cashback vs Discount
- Variants: Cashback 50%, Discount 50%
- Outputs: Cashback · 50%, Discount · 50%

### 6. End

- Kind: `end`

### 7. Purchase link

- Kind: `whatsapp` (Purchase)
- Subtitle: WhatsApp · shop now
- Template: purchase_link_v1 (Marketing, TEXT)
- Mode: template
- Body variables: `{{1}}` <- `contact.first_name`
- Outputs: Buy now, Text Reply Received, Timeout, Failure

### 8. WhatsApp winback offer · Cashback

- Kind: `whatsapp` (Cashback)
- Subtitle: Variant · Cashback angle
- Template: winback_cashback_v1 (Marketing, TEXT)
- Mode: template
- Body variables: `{{1}}` <- `contact.first_name`
- Outputs: Claim cashback, No thanks, Text Reply Received, Timeout, Failure

### 9. WhatsApp winback offer · Discount

- Kind: `whatsapp` (Discount)
- Subtitle: Variant · Discount angle
- Template: winback_discount_v1 (Marketing, TEXT)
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

### 11. Purchase link

- Kind: `whatsapp` (Purchase)
- Subtitle: WhatsApp · shop now
- Template: purchase_link_v1 (Marketing, TEXT)
- Mode: template
- Body variables: `{{1}}` <- `contact.first_name`
- Outputs: Buy now, Text Reply Received, Timeout, Failure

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

### 15. SMS winback offer

- Kind: `sms` (SMS winback)
- Subtitle: SMS · cart recovery
- Template: cart_recovery_promo (Promotional, sender PIOFFR)
- Variables: `name` <- `contact.first_name`, `item` <- `contact.last_item`, `discount` <- "15", `link` <- "picomm.in/shop"
- Outputs: Delivered, Failed, Timeout

### 16. Voice AI follow-up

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
| 2. Audience | next | 3. CLTV branch |
| 3. CLTV branch | High CLTV | 4. Voice AI winback call |
| 4. Voice AI winback call | Success | 7. Purchase link |
| 7. Purchase link | Buy now | 10. Purchase check |
| 7. Purchase link | Text Reply Received | 10. Purchase check |
| 7. Purchase link | Timeout | 10. Purchase check |
| 7. Purchase link | Failure | 10. Purchase check |
| 10. Purchase check | Purchased | 6. End |
| 10. Purchase check | Not purchased | 12. Voice AI follow-up |
| 12. Voice AI follow-up | Success | 6. End |
| 3. CLTV branch | Medium / low | 5. A/B split |
| 5. A/B split | Cashback · 50% | 8. WhatsApp winback offer · Cashback |
| 5. A/B split | Discount · 50% | 9. WhatsApp winback offer · Discount |
| 8. WhatsApp winback offer · Cashback | Claim cashback | 11. Purchase link |
| 8. WhatsApp winback offer · Cashback | No thanks | 11. Purchase link |
| 8. WhatsApp winback offer · Cashback | Text Reply Received | 11. Purchase link |
| 8. WhatsApp winback offer · Cashback | Timeout | 11. Purchase link |
| 8. WhatsApp winback offer · Cashback | Failure | 11. Purchase link |
| 9. WhatsApp winback offer · Discount | Shop now | 11. Purchase link |
| 9. WhatsApp winback offer · Discount | Text Reply Received | 11. Purchase link |
| 9. WhatsApp winback offer · Discount | Timeout | 11. Purchase link |
| 9. WhatsApp winback offer · Discount | Failure | 11. Purchase link |
| 11. Purchase link | Buy now | 13. Delay · 23 hours |
| 11. Purchase link | Text Reply Received | 13. Delay · 23 hours |
| 11. Purchase link | Timeout | 13. Delay · 23 hours |
| 11. Purchase link | Failure | 13. Delay · 23 hours |
| 13. Delay · 23 hours | next | 14. Purchased? |
| 14. Purchased? | Yes | 6. End |
| 14. Purchased? | No | 15. SMS winback offer |
| 15. SMS winback offer | Delivered | 6. End |
| 15. SMS winback offer | Failed | 16. Voice AI follow-up |
| 15. SMS winback offer | Timeout | 16. Voice AI follow-up |
| 16. Voice AI follow-up | Success | 6. End |
| 3. CLTV branch | Default / else | 6. End |
| 10. Purchase check | Default / else | 6. End |
| 14. Purchased? | Default / else | 6. End |

## Channel templates used

### WhatsApp: purchase_link_v1

| Field | Value |
|---|---|
| Template name | `purchase_link_v1` |
| Category | Marketing |
| Language | en |
| Header format | TEXT |

Body (max 1,024 characters; must not start or end with a variable):
```text
Hi {{1}}, the {{2}} you liked is back in your reach. Buy now and we'll ship it today.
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

### WhatsApp: winback_cashback_v1

| Field | Value |
|---|---|
| Template name | `winback_cashback_v1` |
| Category | Marketing |
| Language | en |
| Header format | TEXT |

Body (max 1,024 characters; must not start or end with a variable):
```text
We miss you {{1}}! Come back for ₹{{2}} cashback on your next order. Claim it below.
```

Footer (max 60 characters, no variables):
```text
Reply STOP to opt out
```

Buttons:

| # | Type | Text | Value | Click tracking |
|---|---|---|---|---|
| 1 | URL | Claim cashback | - | On |
| 2 | Quick Reply | No thanks | - | - |

Variables: `{{1}}`, `{{2}}` (positional; a sample value per variable is required for Meta review).

### WhatsApp: winback_discount_v1

| Field | Value |
|---|---|
| Template name | `winback_discount_v1` |
| Category | Marketing |
| Language | en |
| Header format | TEXT |

Body (max 1,024 characters; must not start or end with a variable):
```text
{{1}}, here's {{2}}% off to welcome you back. Shop your favourites before {{3}}.
```

Footer (max 60 characters, no variables):
```text
Reply STOP to opt out
```

Buttons:

| # | Type | Text | Value | Click tracking |
|---|---|---|---|---|
| 1 | URL | Shop now | - | On |

Variables: `{{1}}`, `{{2}}`, `{{3}}` (positional; a sample value per variable is required for Meta review).

### SMS: cart_recovery_promo

| Field | Value |
|---|---|
| DLT template id | `1107168421339104782` |
| Category | Promotional |
| Sender | PIOFFR |
| PE id | `1101473820000034521` |

```text
{{name}}, you left {{item}} in your cart. Complete your order today and get {{discount}}% off. {{link}} - PICOMM
```

## Agents used

- `reactivation_voice`

## Build notes

- Read-only catalog graph, shipped with the platform. "Add workflow" clones it into a new journey in Draft status (same nodes, edges, configs and outputs) and opens the Journeys builder on it. The source graph is never mutated.
- Every channel template referenced must exist in the shared template stores (WhatsApp templates are WABA-scoped and Approved-only in the WhatsApp node).
- Node outputs are derived, not hand-authored: WhatsApp branches come from branchable template buttons plus reply / timeout; RCS from every button plus delivered / failed / timeout.
