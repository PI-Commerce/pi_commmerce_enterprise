# Workflow: Retail · Reward Expiry

> Common to every merchant: this starting point is part of the curated Explore catalog (Templates -> Explore). It is read-only in Explore; "Use this" / "Add workflow" always produces the merchant's own copy and never mutates this source.

| Field | Value |
|---|---|
| Explore id | `wf_reward_expiry` |
| Example graph id | `c_ex8` |
| Campaign name on clone | Retail · Reward Expiry |
| Collections | Re-engagement, Retail & E-commerce |
| Tags | WhatsApp, delay |
| Graph size | 17 nodes, 45 edges |

## Purpose

Remind members of expiring loyalty points and drive a redemption before they lapse.

## Flow at a glance

```mermaid
flowchart LR
  n1["1. Start (start)"]
  n2["2. Audience (audience)"]
  n3["3. Points branch (conditional)"]
  n4["4. Voice AI reminder (voiceCall)"]
  n5["5. A/B split (abSplit)"]
  n6["6. End (end)"]
  n7["7. Redemption link (whatsapp)"]
  n8["8. WhatsApp expiry alert · Urgency (whatsapp)"]
  n9["9. WhatsApp expiry alert · Offer (whatsapp)"]
  n10["10. Redemption check (conditional)"]
  n11["11. Redemption link (whatsapp)"]
  n12["12. WhatsApp final reminder (whatsapp)"]
  n13["13. Delay · 23 hours (delay)"]
  n14["14. WhatsApp reminder (whatsapp)"]
  n15["15. SMS festive offer (sms)"]
  n16["16. Redemption check (conditional)"]
  n17["17. WhatsApp final reminder (whatsapp)"]
  n1 -- "next" --> n2
  n2 -- "next" --> n3
  n3 -- "  1000 points" --> n4
  n4 -- "Success" --> n7
  n7 -- "Redeem now" --> n10
  n7 -- "Text Reply Received" --> n10
  n7 -- "Timeout" --> n10
  n7 -- "Failure" --> n10
  n10 -- "Redeemed" --> n6
  n10 -- "Not redeemed" --> n12
  n12 -- "Text Reply Received" --> n6
  n12 -- "Timeout" --> n6
  n12 -- "Failure" --> n6
  n3 -- "≤ 1000 points" --> n5
  n5 -- "Urgency · 50%" --> n8
  n5 -- "Offer · 50%" --> n9
  n8 -- "Redeem now" --> n11
  n8 -- "Text Reply Received" --> n11
  n8 -- "Timeout" --> n11
  n8 -- "Failure" --> n11
  n9 -- "Redeem now" --> n11
  n9 -- "Not interested" --> n11
  n9 -- "Text Reply Received" --> n11
  n9 -- "Timeout" --> n11
  n9 -- "Failure" --> n11
  n11 -- "Redeem now" --> n13
  n11 -- "Text Reply Received" --> n13
  n11 -- "Timeout" --> n13
  n11 -- "Failure" --> n13
  n13 -- "next" --> n14
  n14 -- "Redeem now" --> n15
  n14 -- "Text Reply Received" --> n15
  n14 -- "Timeout" --> n15
  n14 -- "Failure" --> n15
  n15 -- "Delivered" --> n16
  n15 -- "Failed" --> n16
  n15 -- "Timeout" --> n16
  n16 -- "Redeemed" --> n6
  n16 -- "Not redeemed" --> n17
  n17 -- "Text Reply Received" --> n6
  n17 -- "Timeout" --> n6
  n17 -- "Failure" --> n6
  n3 -- "Default / else" --> n6
  n10 -- "Default / else" --> n6
  n16 -- "Default / else" --> n6
```

## Nodes in flow order

### 1. Start

- Kind: `start`

### 2. Audience

- Kind: `audience` (Audience)
- Subtitle: CSV · reward members
- Source: csv
- File: audience.csv
- Primary key: customer_id
- Phone column: phone
- Columns: `customer_id`, `phone`, `first_name`, `points`, `tier`

### 3. Points branch

- Kind: `conditional` (Points)
- Subtitle: Route on reward_points
- Branch "> 1000 points": `reward_points` greater than 1000
- Branch "≤ 1000 points": `reward_points` less than or equal to 1000
- Default / else: anything that matches no branch
- Outputs: > 1000 points, ≤ 1000 points, Default / else

### 4. Voice AI reminder

- Kind: `voiceCall` (Voice AI)
- Subtitle: Reward reminder call
- Agent: reactivation_voice
- Input variables: `{{name}}` <- `contact.first_name`, `{{phone}}` <- `contact.phone`
- Calling window: 10:00 to 19:00 Asia/Kolkata (IST)
- Max attempts: 2
- Retry interval: 1 hour
- Outputs: Success, Failure

### 5. A/B split

- Kind: `abSplit` (A/B split)
- Subtitle: Expiry alert · Urgency vs Offer
- Variants: Urgency 50%, Offer 50%
- Outputs: Urgency · 50%, Offer · 50%

### 6. End

- Kind: `end`

### 7. Redemption link

- Kind: `whatsapp` (Redemption)
- Subtitle: WhatsApp · redeem now
- Template: redemption_link_v1 (Marketing, TEXT)
- Mode: template
- Body variables: `{{1}}` <- `contact.first_name`
- Outputs: Redeem now, Text Reply Received, Timeout, Failure

### 8. WhatsApp expiry alert · Urgency

- Kind: `whatsapp` (Urgency)
- Subtitle: Variant · Urgency angle
- Template: reward_urgency_v1 (Marketing, TEXT)
- Mode: template
- Body variables: `{{1}}` <- `contact.first_name`
- Outputs: Redeem now, Text Reply Received, Timeout, Failure

### 9. WhatsApp expiry alert · Offer

- Kind: `whatsapp` (Offer)
- Subtitle: Variant · Offer angle
- Template: reward_offer_v1 (Marketing, TEXT)
- Mode: template
- Body variables: `{{1}}` <- `contact.first_name`
- Outputs: Redeem now, Not interested, Text Reply Received, Timeout, Failure

### 10. Redemption check

- Kind: `conditional` (Redemption)
- Subtitle: Route on redemption_status
- Branch "Redeemed": `redemption_status` equals redeemed
- Branch "Not redeemed": `redemption_status` equals pending
- Default / else: anything that matches no branch
- Outputs: Redeemed, Not redeemed, Default / else

### 11. Redemption link

- Kind: `whatsapp` (Redemption)
- Subtitle: WhatsApp · redeem now
- Template: redemption_link_v1 (Marketing, TEXT)
- Mode: template
- Body variables: `{{1}}` <- `contact.first_name`
- Outputs: Redeem now, Text Reply Received, Timeout, Failure

### 12. WhatsApp final reminder

- Kind: `whatsapp` (WhatsApp)
- Subtitle: WhatsApp · last chance
- Template: reward_final_v1 (Marketing, TEXT)
- Mode: template
- Body variables: `{{1}}` <- `contact.first_name`
- Outputs: Text Reply Received, Timeout, Failure

### 13. Delay · 23 hours

- Kind: `delay` (23 hours)
- Subtitle: Wait 23 hours
- Wait: 23 hours

### 14. WhatsApp reminder

- Kind: `whatsapp` (WhatsApp)
- Subtitle: WhatsApp · redeem now
- Template: redemption_link_v1 (Marketing, TEXT)
- Mode: template
- Body variables: `{{1}}` <- `contact.first_name`
- Outputs: Redeem now, Text Reply Received, Timeout, Failure

### 15. SMS festive offer

- Kind: `sms` (SMS festive)
- Subtitle: SMS · festive reminder (Hindi)
- Template: festive_offer_hindi (Promotional, sender PIOFFR)
- Variables: `name` <- `contact.first_name`, `festival` <- "Diwali", `discount` <- "20", `expiry_date` <- `contact.expiry_date`, `link` <- "picomm.in/offer"
- Outputs: Delivered, Failed, Timeout

### 16. Redemption check

- Kind: `conditional` (Redemption)
- Subtitle: Route on redemption_status
- Branch "Redeemed": `redemption_status` equals redeemed
- Branch "Not redeemed": `redemption_status` equals pending
- Default / else: anything that matches no branch
- Outputs: Redeemed, Not redeemed, Default / else

### 17. WhatsApp final reminder

- Kind: `whatsapp` (WhatsApp)
- Subtitle: WhatsApp · last chance
- Template: reward_final_v1 (Marketing, TEXT)
- Mode: template
- Body variables: `{{1}}` <- `contact.first_name`
- Outputs: Text Reply Received, Timeout, Failure

## Edges

| From | Branch / output | To |
|---|---|---|
| 1. Start | next | 2. Audience |
| 2. Audience | next | 3. Points branch |
| 3. Points branch | > 1000 points | 4. Voice AI reminder |
| 4. Voice AI reminder | Success | 7. Redemption link |
| 7. Redemption link | Redeem now | 10. Redemption check |
| 7. Redemption link | Text Reply Received | 10. Redemption check |
| 7. Redemption link | Timeout | 10. Redemption check |
| 7. Redemption link | Failure | 10. Redemption check |
| 10. Redemption check | Redeemed | 6. End |
| 10. Redemption check | Not redeemed | 12. WhatsApp final reminder |
| 12. WhatsApp final reminder | Text Reply Received | 6. End |
| 12. WhatsApp final reminder | Timeout | 6. End |
| 12. WhatsApp final reminder | Failure | 6. End |
| 3. Points branch | ≤ 1000 points | 5. A/B split |
| 5. A/B split | Urgency · 50% | 8. WhatsApp expiry alert · Urgency |
| 5. A/B split | Offer · 50% | 9. WhatsApp expiry alert · Offer |
| 8. WhatsApp expiry alert · Urgency | Redeem now | 11. Redemption link |
| 8. WhatsApp expiry alert · Urgency | Text Reply Received | 11. Redemption link |
| 8. WhatsApp expiry alert · Urgency | Timeout | 11. Redemption link |
| 8. WhatsApp expiry alert · Urgency | Failure | 11. Redemption link |
| 9. WhatsApp expiry alert · Offer | Redeem now | 11. Redemption link |
| 9. WhatsApp expiry alert · Offer | Not interested | 11. Redemption link |
| 9. WhatsApp expiry alert · Offer | Text Reply Received | 11. Redemption link |
| 9. WhatsApp expiry alert · Offer | Timeout | 11. Redemption link |
| 9. WhatsApp expiry alert · Offer | Failure | 11. Redemption link |
| 11. Redemption link | Redeem now | 13. Delay · 23 hours |
| 11. Redemption link | Text Reply Received | 13. Delay · 23 hours |
| 11. Redemption link | Timeout | 13. Delay · 23 hours |
| 11. Redemption link | Failure | 13. Delay · 23 hours |
| 13. Delay · 23 hours | next | 14. WhatsApp reminder |
| 14. WhatsApp reminder | Redeem now | 15. SMS festive offer |
| 14. WhatsApp reminder | Text Reply Received | 15. SMS festive offer |
| 14. WhatsApp reminder | Timeout | 15. SMS festive offer |
| 14. WhatsApp reminder | Failure | 15. SMS festive offer |
| 15. SMS festive offer | Delivered | 16. Redemption check |
| 15. SMS festive offer | Failed | 16. Redemption check |
| 15. SMS festive offer | Timeout | 16. Redemption check |
| 16. Redemption check | Redeemed | 6. End |
| 16. Redemption check | Not redeemed | 17. WhatsApp final reminder |
| 17. WhatsApp final reminder | Text Reply Received | 6. End |
| 17. WhatsApp final reminder | Timeout | 6. End |
| 17. WhatsApp final reminder | Failure | 6. End |
| 3. Points branch | Default / else | 6. End |
| 10. Redemption check | Default / else | 6. End |
| 16. Redemption check | Default / else | 6. End |

## Channel templates used

### WhatsApp: redemption_link_v1

| Field | Value |
|---|---|
| Template name | `redemption_link_v1` |
| Category | Marketing |
| Language | en |
| Header format | TEXT |

Body (max 1,024 characters; must not start or end with a variable):
```text
Hi {{1}}, you have {{2}} reward points expiring on {{3}}. Redeem them before they're gone.
```

Footer (max 60 characters, no variables):
```text
Paytm
```

Buttons:

| # | Type | Text | Value | Click tracking |
|---|---|---|---|---|
| 1 | URL | Redeem now | - | On |

Variables: `{{1}}`, `{{2}}`, `{{3}}` (positional; a sample value per variable is required for Meta review).

### WhatsApp: reward_urgency_v1

| Field | Value |
|---|---|
| Template name | `reward_urgency_v1` |
| Category | Marketing |
| Language | en |
| Header format | TEXT |

Body (max 1,024 characters; must not start or end with a variable):
```text
{{1}}, your {{2}} points expire in {{3}} days. Redeem now for instant savings.
```

Footer (max 60 characters, no variables):
```text
Paytm
```

Buttons:

| # | Type | Text | Value | Click tracking |
|---|---|---|---|---|
| 1 | URL | Redeem now | - | On |

Variables: `{{1}}`, `{{2}}`, `{{3}}` (positional; a sample value per variable is required for Meta review).

### WhatsApp: reward_offer_v1

| Field | Value |
|---|---|
| Template name | `reward_offer_v1` |
| Category | Marketing |
| Language | en |
| Header format | TEXT |

Body (max 1,024 characters; must not start or end with a variable):
```text
{{1}}, turn your {{2}} points into ₹{{3}} off your next order. Redeem below.
```

Footer (max 60 characters, no variables):
```text
Paytm
```

Buttons:

| # | Type | Text | Value | Click tracking |
|---|---|---|---|---|
| 1 | URL | Redeem now | - | On |
| 2 | Quick Reply | Not interested | - | - |

Variables: `{{1}}`, `{{2}}`, `{{3}}` (positional; a sample value per variable is required for Meta review).

### WhatsApp: reward_final_v1

| Field | Value |
|---|---|
| Template name | `reward_final_v1` |
| Category | Marketing |
| Language | en |
| Header format | TEXT |

Body (max 1,024 characters; must not start or end with a variable):
```text
Last chance {{1}} — your {{2}} reward points expire tonight. Don't let them go to waste.
```

Footer (max 60 characters, no variables):
```text
Paytm
```

Variables: `{{1}}`, `{{2}}` (positional; a sample value per variable is required for Meta review).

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

## Agents used

- `reactivation_voice`

## Build notes

- Read-only catalog graph, shipped with the platform. "Add workflow" clones it into a new journey in Draft status (same nodes, edges, configs and outputs) and opens the Journeys builder on it. The source graph is never mutated.
- Every channel template referenced must exist in the shared template stores (WhatsApp templates are WABA-scoped and Approved-only in the WhatsApp node).
- Node outputs are derived, not hand-authored: WhatsApp branches come from branchable template buttons plus reply / timeout; RCS from every button plus delivered / failed / timeout.
