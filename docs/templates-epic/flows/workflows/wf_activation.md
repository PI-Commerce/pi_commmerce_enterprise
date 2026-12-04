# Workflow: Retail · Activation

> Common to every merchant: this starting point is part of the curated Explore catalog (Templates -> Explore). It is read-only in Explore; "Use this" / "Add workflow" always produces the merchant's own copy and never mutates this source.

| Field | Value |
|---|---|
| Explore id | `wf_activation` |
| Example graph id | `c_ex7` |
| Campaign name on clone | Retail · Activation |
| Collections | Retail & E-commerce, Marketing & Growth |
| Tags | WhatsApp, RCS, A/B split |
| Graph size | 18 nodes, 45 edges |

## Purpose

Welcome and activate new shoppers with a tiered WhatsApp + RCS onboarding journey.

## Flow at a glance

```mermaid
flowchart LR
  n1["1. Start (start)"]
  n2["2. Audience (audience)"]
  n3["3. Intent branch (conditional)"]
  n4["4. Voice AI assisted purchase (voiceCall)"]
  n5["5. A/B split (abSplit)"]
  n6["6. End (end)"]
  n7["7. Cart link (whatsapp)"]
  n8["8. WhatsApp welcome offer · Discount (whatsapp)"]
  n9["9. WhatsApp welcome offer · Free delivery (whatsapp)"]
  n10["10. Order check (conditional)"]
  n11["11. Cart link (whatsapp)"]
  n12["12. Voice AI follow-up (voiceCall)"]
  n13["13. Delay · 23 hours (delay)"]
  n14["14. WhatsApp reminder + cart link (whatsapp)"]
  n15["15. SMS order confirmation (sms)"]
  n16["16. Conversion check (conditional)"]
  n17["17. Voice AI follow-up (voiceCall)"]
  n18["18. Cart link (whatsapp)"]
  n1 -- "next" --> n2
  n2 -- "next" --> n3
  n3 -- "High intent" --> n4
  n4 -- "Success" --> n7
  n7 -- "Complete order" --> n10
  n7 -- "Text Reply Received" --> n10
  n7 -- "Timeout" --> n10
  n7 -- "Failure" --> n10
  n10 -- "Converted" --> n6
  n10 -- "Not converted" --> n12
  n12 -- "Success" --> n6
  n3 -- "Low intent" --> n5
  n5 -- "Discount · 50%" --> n8
  n5 -- "Free delivery · 50%" --> n9
  n8 -- "Shop now" --> n11
  n8 -- "Not now" --> n11
  n8 -- "Text Reply Received" --> n11
  n8 -- "Timeout" --> n11
  n8 -- "Failure" --> n11
  n9 -- "Order now" --> n11
  n9 -- "Text Reply Received" --> n11
  n9 -- "Timeout" --> n11
  n9 -- "Failure" --> n11
  n11 -- "Complete order" --> n13
  n11 -- "Text Reply Received" --> n13
  n11 -- "Timeout" --> n13
  n11 -- "Failure" --> n13
  n13 -- "next" --> n14
  n14 -- "Complete order" --> n15
  n14 -- "Text Reply Received" --> n15
  n14 -- "Timeout" --> n15
  n14 -- "Failure" --> n15
  n15 -- "Delivered" --> n16
  n15 -- "Failed" --> n16
  n15 -- "Timeout" --> n16
  n16 -- "Converted" --> n6
  n16 -- "Not converted" --> n17
  n17 -- "Success" --> n18
  n18 -- "Complete order" --> n6
  n18 -- "Text Reply Received" --> n6
  n18 -- "Timeout" --> n6
  n18 -- "Failure" --> n6
  n3 -- "Default / else" --> n6
  n10 -- "Default / else" --> n6
  n16 -- "Default / else" --> n6
```

## Nodes in flow order

### 1. Start

- Kind: `start`

### 2. Audience

- Kind: `audience` (Audience)
- Subtitle: CSV · newly registered users
- Source: csv
- File: audience.csv
- Primary key: customer_id
- Phone column: phone
- Columns: `customer_id`, `phone`, `first_name`, `intent`, `fav_category`

### 3. Intent branch

- Kind: `conditional` (Intent)
- Subtitle: Route on intent
- Branch "High intent": `intent` equals high
- Branch "Low intent": `intent` equals low
- Default / else: anything that matches no branch
- Outputs: High intent, Low intent, Default / else

### 4. Voice AI assisted purchase

- Kind: `voiceCall` (Voice AI)
- Subtitle: Guided first purchase
- Agent: reactivation_voice
- Input variables: `{{name}}` <- `contact.first_name`, `{{phone}}` <- `contact.phone`
- Calling window: 10:00 to 19:00 Asia/Kolkata (IST)
- Max attempts: 2
- Retry interval: 1 hour
- Outputs: Success, Failure

### 5. A/B split

- Kind: `abSplit` (A/B split)
- Subtitle: Welcome offer · Discount vs Free delivery
- Variants: Discount 50%, Free delivery 50%
- Outputs: Discount · 50%, Free delivery · 50%

### 6. End

- Kind: `end`

### 7. Cart link

- Kind: `whatsapp` (Cart link)
- Subtitle: WhatsApp · complete order
- Template: cart_link_v1 (Marketing, TEXT)
- Mode: template
- Body variables: `{{1}}` <- `contact.first_name`
- Outputs: Complete order, Text Reply Received, Timeout, Failure

### 8. WhatsApp welcome offer · Discount

- Kind: `whatsapp` (Discount)
- Subtitle: Variant · Discount angle
- Template: activation_discount_v1 (Marketing, TEXT)
- Mode: template
- Body variables: `{{1}}` <- `contact.first_name`
- Outputs: Shop now, Not now, Text Reply Received, Timeout, Failure

### 9. WhatsApp welcome offer · Free delivery

- Kind: `whatsapp` (Free deliver)
- Subtitle: Variant · Free delivery angle
- Template: activation_free_delivery_v1 (Marketing, TEXT)
- Mode: template
- Body variables: `{{1}}` <- `contact.first_name`
- Outputs: Order now, Text Reply Received, Timeout, Failure

### 10. Order check

- Kind: `conditional` (Order check)
- Subtitle: Route on order_status
- Branch "Converted": `order_status` equals placed
- Branch "Not converted": `order_status` equals pending
- Default / else: anything that matches no branch
- Outputs: Converted, Not converted, Default / else

### 11. Cart link

- Kind: `whatsapp` (Cart link)
- Subtitle: WhatsApp · complete order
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

### 14. WhatsApp reminder + cart link

- Kind: `whatsapp` (WhatsApp)
- Subtitle: WhatsApp · complete order
- Template: cart_link_v1 (Marketing, TEXT)
- Mode: template
- Body variables: `{{1}}` <- `contact.first_name`
- Outputs: Complete order, Text Reply Received, Timeout, Failure

### 15. SMS order confirmation

- Kind: `sms` (SMS order)
- Subtitle: SMS · order confirmed
- Template: order_confirm_txn (Transactional, sender PICOMM)
- Variables: `name` <- `contact.first_name`, `order_id` <- `contact.customer_id`, `amount` <- `contact.order_value`, `eta` <- `contact.delivery_eta`, `link` <- "picomm.in/track"
- Outputs: Delivered, Failed, Timeout

### 16. Conversion check

- Kind: `conditional` (Conversion)
- Subtitle: Route on order_status
- Branch "Converted": `order_status` equals placed
- Branch "Not converted": `order_status` equals pending
- Default / else: anything that matches no branch
- Outputs: Converted, Not converted, Default / else

### 17. Voice AI follow-up

- Kind: `voiceCall` (Voice AI)
- Subtitle: Reattempt · 1 retry
- Agent: reactivation_voice
- Input variables: `{{name}}` <- `contact.first_name`, `{{phone}}` <- `contact.phone`
- Calling window: 10:00 to 19:00 Asia/Kolkata (IST)
- Max attempts: 1
- Retry interval: 1 hour
- Outputs: Success, Failure

### 18. Cart link

- Kind: `whatsapp` (Cart link)
- Subtitle: WhatsApp · complete order
- Template: cart_link_v1 (Marketing, TEXT)
- Mode: template
- Body variables: `{{1}}` <- `contact.first_name`
- Outputs: Complete order, Text Reply Received, Timeout, Failure

## Edges

| From | Branch / output | To |
|---|---|---|
| 1. Start | next | 2. Audience |
| 2. Audience | next | 3. Intent branch |
| 3. Intent branch | High intent | 4. Voice AI assisted purchase |
| 4. Voice AI assisted purchase | Success | 7. Cart link |
| 7. Cart link | Complete order | 10. Order check |
| 7. Cart link | Text Reply Received | 10. Order check |
| 7. Cart link | Timeout | 10. Order check |
| 7. Cart link | Failure | 10. Order check |
| 10. Order check | Converted | 6. End |
| 10. Order check | Not converted | 12. Voice AI follow-up |
| 12. Voice AI follow-up | Success | 6. End |
| 3. Intent branch | Low intent | 5. A/B split |
| 5. A/B split | Discount · 50% | 8. WhatsApp welcome offer · Discount |
| 5. A/B split | Free delivery · 50% | 9. WhatsApp welcome offer · Free delivery |
| 8. WhatsApp welcome offer · Discount | Shop now | 11. Cart link |
| 8. WhatsApp welcome offer · Discount | Not now | 11. Cart link |
| 8. WhatsApp welcome offer · Discount | Text Reply Received | 11. Cart link |
| 8. WhatsApp welcome offer · Discount | Timeout | 11. Cart link |
| 8. WhatsApp welcome offer · Discount | Failure | 11. Cart link |
| 9. WhatsApp welcome offer · Free delivery | Order now | 11. Cart link |
| 9. WhatsApp welcome offer · Free delivery | Text Reply Received | 11. Cart link |
| 9. WhatsApp welcome offer · Free delivery | Timeout | 11. Cart link |
| 9. WhatsApp welcome offer · Free delivery | Failure | 11. Cart link |
| 11. Cart link | Complete order | 13. Delay · 23 hours |
| 11. Cart link | Text Reply Received | 13. Delay · 23 hours |
| 11. Cart link | Timeout | 13. Delay · 23 hours |
| 11. Cart link | Failure | 13. Delay · 23 hours |
| 13. Delay · 23 hours | next | 14. WhatsApp reminder + cart link |
| 14. WhatsApp reminder + cart link | Complete order | 15. SMS order confirmation |
| 14. WhatsApp reminder + cart link | Text Reply Received | 15. SMS order confirmation |
| 14. WhatsApp reminder + cart link | Timeout | 15. SMS order confirmation |
| 14. WhatsApp reminder + cart link | Failure | 15. SMS order confirmation |
| 15. SMS order confirmation | Delivered | 16. Conversion check |
| 15. SMS order confirmation | Failed | 16. Conversion check |
| 15. SMS order confirmation | Timeout | 16. Conversion check |
| 16. Conversion check | Converted | 6. End |
| 16. Conversion check | Not converted | 17. Voice AI follow-up |
| 17. Voice AI follow-up | Success | 18. Cart link |
| 18. Cart link | Complete order | 6. End |
| 18. Cart link | Text Reply Received | 6. End |
| 18. Cart link | Timeout | 6. End |
| 18. Cart link | Failure | 6. End |
| 3. Intent branch | Default / else | 6. End |
| 10. Order check | Default / else | 6. End |
| 16. Conversion check | Default / else | 6. End |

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

### WhatsApp: activation_discount_v1

| Field | Value |
|---|---|
| Template name | `activation_discount_v1` |
| Category | Marketing |
| Language | en |
| Header format | TEXT |

Body (max 1,024 characters; must not start or end with a variable):
```text
Welcome {{1}}! Here's {{2}}% off your first order. Shop now before it expires on {{3}}.
```

Footer (max 60 characters, no variables):
```text
Reply STOP to opt out
```

Buttons:

| # | Type | Text | Value | Click tracking |
|---|---|---|---|---|
| 1 | URL | Shop now | - | On |
| 2 | Quick Reply | Not now | - | - |

Variables: `{{1}}`, `{{2}}`, `{{3}}` (positional; a sample value per variable is required for Meta review).

### WhatsApp: activation_free_delivery_v1

| Field | Value |
|---|---|
| Template name | `activation_free_delivery_v1` |
| Category | Marketing |
| Language | en |
| Header format | TEXT |

Body (max 1,024 characters; must not start or end with a variable):
```text
{{1}}, enjoy free delivery on your first order this week. Tap to start shopping.
```

Footer (max 60 characters, no variables):
```text
Reply STOP to opt out
```

Buttons:

| # | Type | Text | Value | Click tracking |
|---|---|---|---|---|
| 1 | URL | Order now | - | On |

Variables: `{{1}}` (positional; a sample value per variable is required for Meta review).

### SMS: order_confirm_txn

| Field | Value |
|---|---|
| DLT template id | `1107168420993847112` |
| Category | Transactional |
| Sender | PICOMM |
| PE id | `1101473820000034521` |

```text
Hi {{name}}, your order {{order_id}} of Rs {{amount}} is confirmed and will be delivered by {{eta}}. Track: {{link}} - PICOMM
```

## Agents used

- `reactivation_voice`

## Build notes

- Read-only catalog graph, shipped with the platform. "Add workflow" clones it into a new journey in Draft status (same nodes, edges, configs and outputs) and opens the Journeys builder on it. The source graph is never mutated.
- Every channel template referenced must exist in the shared template stores (WhatsApp templates are WABA-scoped and Approved-only in the WhatsApp node).
- Node outputs are derived, not hand-authored: WhatsApp branches come from branchable template buttons plus reply / timeout; RCS from every button plus delivered / failed / timeout.
