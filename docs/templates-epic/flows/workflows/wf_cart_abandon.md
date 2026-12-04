# Workflow: D2C · Cart Abandonment

> Common to every merchant: this starting point is part of the curated Explore catalog (Templates -> Explore). It is read-only in Explore; "Use this" / "Add workflow" always produces the merchant's own copy and never mutates this source.

| Field | Value |
|---|---|
| Explore id | `wf_cart_abandon` |
| Example graph id | `c_ex14` |
| Campaign name on clone | D2C · Cart Abandonment |
| Collections | Retail & E-commerce, Re-engagement |
| Tags | WhatsApp, delay, offer |
| Graph size | 16 nodes, 35 edges |

## Purpose

Recover abandoned carts with a timed WhatsApp offer and a fallback reminder.

## Flow at a glance

```mermaid
flowchart LR
  n1["1. Start (start)"]
  n2["2. Audience (audience)"]
  n3["3. Enrich cart context (aiTransform)"]
  n4["4. Cart value branch (conditional)"]
  n5["5. Voice AI recovery call (voiceCall)"]
  n6["6. A/B split (abSplit)"]
  n7["7. End (end)"]
  n8["8. Cart link (whatsapp)"]
  n9["9. WhatsApp cart reminder · Discount (whatsapp)"]
  n10["10. WhatsApp cart reminder · Free shipping (whatsapp)"]
  n11["11. Purchase check (conditional)"]
  n12["12. Purchase link (whatsapp)"]
  n13["13. Voice AI reminder (voiceCall)"]
  n14["14. Delay · 23 hours (delay)"]
  n15["15. Purchased? (conditional)"]
  n16["16. Voice AI reminder (voiceCall)"]
  n1 -- "next" --> n2
  n2 -- "next" --> n3
  n3 -- "next" --> n4
  n4 -- "  ₹5,000" --> n5
  n5 -- "Success" --> n8
  n8 -- "Complete order" --> n11
  n8 -- "Text Reply Received" --> n11
  n8 -- "Timeout" --> n11
  n8 -- "Failure" --> n11
  n11 -- "Purchased" --> n7
  n11 -- "Not purchased" --> n13
  n13 -- "Success" --> n7
  n4 -- "≤ ₹5,000" --> n6
  n6 -- "Discount · 50%" --> n9
  n6 -- "Free shipping · 50%" --> n10
  n9 -- "Claim offer" --> n12
  n9 -- "Not now" --> n12
  n9 -- "Text Reply Received" --> n12
  n9 -- "Timeout" --> n12
  n9 -- "Failure" --> n12
  n10 -- "Complete order" --> n12
  n10 -- "Text Reply Received" --> n12
  n10 -- "Timeout" --> n12
  n10 -- "Failure" --> n12
  n12 -- "Complete order" --> n14
  n12 -- "Text Reply Received" --> n14
  n12 -- "Timeout" --> n14
  n12 -- "Failure" --> n14
  n14 -- "next" --> n15
  n15 -- "Yes" --> n7
  n15 -- "No" --> n16
  n16 -- "Success" --> n7
  n4 -- "Default / else" --> n7
  n11 -- "Default / else" --> n7
  n15 -- "Default / else" --> n7
```

## Nodes in flow order

### 1. Start

- Kind: `start`

### 2. Audience

- Kind: `audience` (Audience)
- Subtitle: CSV · cart abandoners
- Source: csv
- File: audience.csv
- Primary key: customer_id
- Phone column: phone
- Columns: `customer_id`, `phone`, `first_name`, `cart_value`, `cart_items`

### 3. Enrich cart context

- Kind: `aiTransform` (Enrich cart)
- Subtitle: 3 AI-derived variables

### 4. Cart value branch

- Kind: `conditional` (Cart value)
- Subtitle: Route on cart_value
- Branch "> ₹5,000": `cart_value` greater than 5000
- Branch "≤ ₹5,000": `cart_value` less than or equal to 5000
- Default / else: anything that matches no branch
- Outputs: > ₹5,000, ≤ ₹5,000, Default / else

### 5. Voice AI recovery call

- Kind: `voiceCall` (Voice AI)
- Subtitle: Cart recovery call
- Agent: reactivation_voice
- Input variables: `{{name}}` <- `contact.first_name`, `{{phone}}` <- `contact.phone`
- Calling window: 10:00 to 19:00 Asia/Kolkata (IST)
- Max attempts: 2
- Retry interval: 1 hour
- Outputs: Success, Failure

### 6. A/B split

- Kind: `abSplit` (A/B split)
- Subtitle: Cart reminder · Discount vs Free shipping
- Variants: Discount 50%, Free shipping 50%
- Outputs: Discount · 50%, Free shipping · 50%

### 7. End

- Kind: `end`

### 8. Cart link

- Kind: `whatsapp` (Cart link)
- Subtitle: WhatsApp · complete purchase
- Template: cart_link_v1 (Marketing, TEXT)
- Mode: template
- Body variables: `{{1}}` <- `contact.first_name`
- Outputs: Complete order, Text Reply Received, Timeout, Failure

### 9. WhatsApp cart reminder · Discount

- Kind: `whatsapp` (Discount)
- Subtitle: Variant · Discount angle
- Template: cart_discount_v1 (Marketing, TEXT)
- Mode: template
- Body variables: `{{1}}` <- `contact.first_name`
- Outputs: Claim offer, Not now, Text Reply Received, Timeout, Failure

### 10. WhatsApp cart reminder · Free shipping

- Kind: `whatsapp` (Free shippin)
- Subtitle: Variant · Free shipping angle
- Template: cart_free_shipping_v1 (Marketing, TEXT)
- Mode: template
- Body variables: `{{1}}` <- `contact.first_name`
- Outputs: Complete order, Text Reply Received, Timeout, Failure

### 11. Purchase check

- Kind: `conditional` (Purchase)
- Subtitle: Route on order_status
- Branch "Purchased": `order_status` equals placed
- Branch "Not purchased": `order_status` equals pending
- Default / else: anything that matches no branch
- Outputs: Purchased, Not purchased, Default / else

### 12. Purchase link

- Kind: `whatsapp` (Purchase)
- Subtitle: WhatsApp · complete purchase
- Template: cart_link_v1 (Marketing, TEXT)
- Mode: template
- Body variables: `{{1}}` <- `contact.first_name`
- Outputs: Complete order, Text Reply Received, Timeout, Failure

### 13. Voice AI reminder

- Kind: `voiceCall` (Voice AI)
- Subtitle: Reattempt · 1 retry
- Agent: reactivation_voice
- Input variables: `{{name}}` <- `contact.first_name`, `{{phone}}` <- `contact.phone`
- Calling window: 10:00 to 19:00 Asia/Kolkata (IST)
- Max attempts: 1
- Retry interval: 1 hour
- Outputs: Success, Failure

### 14. Delay · 23 hours

- Kind: `delay` (23 hours)
- Subtitle: Wait 23 hours
- Wait: 23 hours

### 15. Purchased?

- Kind: `conditional` (Purchased?)
- Subtitle: Route on order_status
- Branch "Yes": `order_status` equals placed
- Branch "No": `order_status` equals pending
- Default / else: anything that matches no branch
- Outputs: Yes, No, Default / else

### 16. Voice AI reminder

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
| 2. Audience | next | 3. Enrich cart context |
| 3. Enrich cart context | next | 4. Cart value branch |
| 4. Cart value branch | > ₹5,000 | 5. Voice AI recovery call |
| 5. Voice AI recovery call | Success | 8. Cart link |
| 8. Cart link | Complete order | 11. Purchase check |
| 8. Cart link | Text Reply Received | 11. Purchase check |
| 8. Cart link | Timeout | 11. Purchase check |
| 8. Cart link | Failure | 11. Purchase check |
| 11. Purchase check | Purchased | 7. End |
| 11. Purchase check | Not purchased | 13. Voice AI reminder |
| 13. Voice AI reminder | Success | 7. End |
| 4. Cart value branch | ≤ ₹5,000 | 6. A/B split |
| 6. A/B split | Discount · 50% | 9. WhatsApp cart reminder · Discount |
| 6. A/B split | Free shipping · 50% | 10. WhatsApp cart reminder · Free shipping |
| 9. WhatsApp cart reminder · Discount | Claim offer | 12. Purchase link |
| 9. WhatsApp cart reminder · Discount | Not now | 12. Purchase link |
| 9. WhatsApp cart reminder · Discount | Text Reply Received | 12. Purchase link |
| 9. WhatsApp cart reminder · Discount | Timeout | 12. Purchase link |
| 9. WhatsApp cart reminder · Discount | Failure | 12. Purchase link |
| 10. WhatsApp cart reminder · Free shipping | Complete order | 12. Purchase link |
| 10. WhatsApp cart reminder · Free shipping | Text Reply Received | 12. Purchase link |
| 10. WhatsApp cart reminder · Free shipping | Timeout | 12. Purchase link |
| 10. WhatsApp cart reminder · Free shipping | Failure | 12. Purchase link |
| 12. Purchase link | Complete order | 14. Delay · 23 hours |
| 12. Purchase link | Text Reply Received | 14. Delay · 23 hours |
| 12. Purchase link | Timeout | 14. Delay · 23 hours |
| 12. Purchase link | Failure | 14. Delay · 23 hours |
| 14. Delay · 23 hours | next | 15. Purchased? |
| 15. Purchased? | Yes | 7. End |
| 15. Purchased? | No | 16. Voice AI reminder |
| 16. Voice AI reminder | Success | 7. End |
| 4. Cart value branch | Default / else | 7. End |
| 11. Purchase check | Default / else | 7. End |
| 15. Purchased? | Default / else | 7. End |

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

### WhatsApp: cart_discount_v1

| Field | Value |
|---|---|
| Template name | `cart_discount_v1` |
| Category | Marketing |
| Language | en |
| Header format | TEXT |

Body (max 1,024 characters; must not start or end with a variable):
```text
Still thinking it over {{1}}? Here's {{2}}% off to complete your order. Offer ends {{3}}.
```

Footer (max 60 characters, no variables):
```text
Reply STOP to opt out
```

Buttons:

| # | Type | Text | Value | Click tracking |
|---|---|---|---|---|
| 1 | URL | Claim offer | - | On |
| 2 | Quick Reply | Not now | - | - |

Variables: `{{1}}`, `{{2}}`, `{{3}}` (positional; a sample value per variable is required for Meta review).

### WhatsApp: cart_free_shipping_v1

| Field | Value |
|---|---|
| Template name | `cart_free_shipping_v1` |
| Category | Marketing |
| Language | en |
| Header format | TEXT |

Body (max 1,024 characters; must not start or end with a variable):
```text
{{1}}, your cart qualifies for free shipping today. Complete your order before the offer expires.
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

## Agents used

- `reactivation_voice`

## Build notes

- Read-only catalog graph, shipped with the platform. "Add workflow" clones it into a new journey in Draft status (same nodes, edges, configs and outputs) and opens the Journeys builder on it. The source graph is never mutated.
- Every channel template referenced must exist in the shared template stores (WhatsApp templates are WABA-scoped and Approved-only in the WhatsApp node).
- Node outputs are derived, not hand-authored: WhatsApp branches come from branchable template buttons plus reply / timeout; RCS from every button plus delivered / failed / timeout.
