# Workflow: Retail · RCS Festive Engagement

> Common to every merchant: this starting point is part of the curated Explore catalog (Templates -> Explore). It is read-only in Explore; "Use this" / "Add workflow" always produces the merchant's own copy and never mutates this source.

| Field | Value |
|---|---|
| Explore id | `wf_rcs_festive` |
| Example graph id | `c_ex19` |
| Campaign name on clone | Retail · RCS Festive Engagement |
| Collections | Marketing & Growth, Retail & E-commerce |
| Tags | RCS, rich card |
| Graph size | 9 nodes, 25 edges |

## Purpose

A rich-card RCS campaign showcasing festive offers with interactive suggestion chips.

## Flow at a glance

```mermaid
flowchart LR
  n1["1. Start (start)"]
  n2["2. Audience (audience)"]
  n3["3. RCS festive offer (rcs)"]
  n4["4. Delay · 1 days (delay)"]
  n5["5. WhatsApp catalog (whatsapp)"]
  n6["6. SMS festive offer (sms)"]
  n7["7. RCS payment reminder (rcs)"]
  n8["8. End (end)"]
  n9["9. WhatsApp cart nudge (whatsapp)"]
  n1 -- "next" --> n2
  n2 -- "next" --> n3
  n3 -- "Shop now" --> n4
  n4 -- "next" --> n9
  n9 -- "Complete order" --> n8
  n9 -- "Text Reply Received" --> n8
  n9 -- "Timeout" --> n8
  n9 -- "Failure" --> n8
  n3 -- "See offers" --> n5
  n3 -- "Visit store" --> n5
  n5 -- "Shop the sale" --> n8
  n5 -- "Text Reply Received" --> n8
  n5 -- "Timeout" --> n8
  n5 -- "Failure" --> n8
  n3 -- "Failed" --> n6
  n6 -- "Delivered" --> n8
  n6 -- "Failed" --> n8
  n6 -- "Timeout" --> n8
  n3 -- "Delivered" --> n7
  n7 -- "Pay now" --> n8
  n7 -- "Need help" --> n8
  n7 -- "Delivered" --> n8
  n7 -- "Failed" --> n8
  n7 -- "Timeout" --> n8
  n3 -- "Timeout" --> n8
```

## Nodes in flow order

### 1. Start

- Kind: `start`

### 2. Audience

- Kind: `audience` (Audience)
- Subtitle: CSV · festive shoppers
- Source: csv
- File: audience.csv
- Primary key: customer_id
- Phone column: phone
- Columns: `customer_id`, `phone`, `first_name`, `fav_category`, `rcs_capable`

### 3. RCS festive offer

- Kind: `rcs` (RCS festive)
- Subtitle: RCS · welcome offer
- Template: welcome_offer_card (RICH_CARD)
- Variables: `{{name}}` <- `contact.first_name`, `{{discount}}` <- `promo.discount_pct`
- Outputs: Shop now, See offers, Visit store, Delivered, Failed, Timeout

### 4. Delay · 1 days

- Kind: `delay` (1 days)
- Subtitle: Wait 1 days
- Wait: 1 days

### 5. WhatsApp catalog

- Kind: `whatsapp` (WhatsApp)
- Subtitle: WhatsApp · browse offers
- Template: sale_link_v1 (Marketing, TEXT)
- Mode: template
- Body variables: `{{1}}` <- `contact.first_name`
- Outputs: Shop the sale, Text Reply Received, Timeout, Failure

### 6. SMS festive offer

- Kind: `sms` (SMS festive)
- Subtitle: SMS · festive reminder (Hindi)
- Template: festive_offer_hindi (Promotional, sender PIOFFR)
- Outputs: Delivered, Failed, Timeout

### 7. RCS payment reminder

- Kind: `rcs` (RCS payment)
- Subtitle: RCS · complete payment
- Template: payment_reminder_text (TEXT)
- Variables: `{{name}}` <- `contact.first_name`, `{{amount}}` <- `order.amount_due`, `{{order_id}}` <- `order.id`
- Outputs: Pay now, Need help, Delivered, Failed, Timeout

### 8. End

- Kind: `end`

### 9. WhatsApp cart nudge

- Kind: `whatsapp` (WhatsApp)
- Subtitle: WhatsApp · complete purchase
- Template: cart_link_v1 (Marketing, TEXT)
- Mode: template
- Body variables: `{{1}}` <- `contact.first_name`
- Outputs: Complete order, Text Reply Received, Timeout, Failure

## Edges

| From | Branch / output | To |
|---|---|---|
| 1. Start | next | 2. Audience |
| 2. Audience | next | 3. RCS festive offer |
| 3. RCS festive offer | Shop now | 4. Delay · 1 days |
| 4. Delay · 1 days | next | 9. WhatsApp cart nudge |
| 9. WhatsApp cart nudge | Complete order | 8. End |
| 9. WhatsApp cart nudge | Text Reply Received | 8. End |
| 9. WhatsApp cart nudge | Timeout | 8. End |
| 9. WhatsApp cart nudge | Failure | 8. End |
| 3. RCS festive offer | See offers | 5. WhatsApp catalog |
| 3. RCS festive offer | Visit store | 5. WhatsApp catalog |
| 5. WhatsApp catalog | Shop the sale | 8. End |
| 5. WhatsApp catalog | Text Reply Received | 8. End |
| 5. WhatsApp catalog | Timeout | 8. End |
| 5. WhatsApp catalog | Failure | 8. End |
| 3. RCS festive offer | Failed | 6. SMS festive offer |
| 6. SMS festive offer | Delivered | 8. End |
| 6. SMS festive offer | Failed | 8. End |
| 6. SMS festive offer | Timeout | 8. End |
| 3. RCS festive offer | Delivered | 7. RCS payment reminder |
| 7. RCS payment reminder | Pay now | 8. End |
| 7. RCS payment reminder | Need help | 8. End |
| 7. RCS payment reminder | Delivered | 8. End |
| 7. RCS payment reminder | Failed | 8. End |
| 7. RCS payment reminder | Timeout | 8. End |
| 3. RCS festive offer | Timeout | 8. End |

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

### RCS: welcome_offer_card

| Field | Value |
|---|---|
| Template name | `welcome_offer_card` |
| Type | Rich card |
| Agent | `acme_promo_bot` |

Card title (max 200 characters):
```text
Welcome to ACME, {{name}}! 🎉
```

Card media: image, vertical. Sample: `https://cdn.picomm.in/rcs/welcome.jpg`. Provider caps apply (JIO / Netcore-VI: JPG, JPEG, GIF, PNG, up to 2 MB).

Card description (max 2,000 characters):
```text
Here's {{discount}}% off your first order. Tap below to start shopping.
```

Suggestions (max 4 per card, label max 25 characters):

| # | Type | Label | Value |
|---|---|---|---|
| 1 | REPLY | Shop now | - |
| 2 | REPLY | See offers | - |
| 3 | URL | Visit store | `https://picomm.in/shop` |

Variables: `{{name}}`, `{{discount}}` (named).

### RCS: payment_reminder_text

| Field | Value |
|---|---|
| Template name | `payment_reminder_text` |
| Type | Text |
| Agent | `acme_utility_bot` |

Body (max 3,072 characters):
```text
Hi {{name}}, your payment of Rs {{amount}} for order {{order_id}} is pending. Complete it to avoid cancellation.
```

Suggestions (max 4 per card, label max 25 characters):

| # | Type | Label | Value |
|---|---|---|---|
| 1 | URL | Pay now | `https://picomm.in/pay/{{order_id}}` |
| 2 | REPLY | Need help | - |

Variables: `{{name}}`, `{{amount}}`, `{{order_id}}` (named).

### SMS: festive_offer_hindi

| Field | Value |
|---|---|
| DLT template id | `1107168421447290318` |
| Category | Promotional |
| Sender | PIOFFR |
| PE id | `1101473820000034521` |

```text
{{name}} जी, {{festival}} पर पाएं {{discount}}% की छूट। ऑफर {{expiry_date}} तक मान्य है। {{link}} - PICOMM
```

## Build notes

- Read-only catalog graph, shipped with the platform. "Add workflow" clones it into a new journey in Draft status (same nodes, edges, configs and outputs) and opens the Journeys builder on it. The source graph is never mutated.
- Every channel template referenced must exist in the shared template stores (WhatsApp templates are WABA-scoped and Approved-only in the WhatsApp node).
- Node outputs are derived, not hand-authored: WhatsApp branches come from branchable template buttons plus reply / timeout; RCS from every button plus delivered / failed / timeout.
