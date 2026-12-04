# Workflow: BFSI · Lead Qualification

> Common to every merchant: this starting point is part of the curated Explore catalog (Templates -> Explore). It is read-only in Explore; "Use this" / "Add workflow" always produces the merchant's own copy and never mutates this source.

| Field | Value |
|---|---|
| Explore id | `wf_lead_qual` |
| Example graph id | `c_ex3` |
| Campaign name on clone | BFSI · Lead Qualification |
| Collections | BFSI |
| Tags | voice agent, conditional, CRM |
| Graph size | 18 nodes, 44 edges |

## Purpose

Qualify inbound loan leads with a voice agent, then route hot leads to a human and nurture the rest.

## Flow at a glance

```mermaid
flowchart LR
  n1["1. Start (start)"]
  n2["2. Audience (audience)"]
  n3["3. Lead score branch (conditional)"]
  n4["4. Voice AI qualification (voiceCall)"]
  n5["5. A/B split (abSplit)"]
  n6["6. WhatsApp awareness content (whatsapp)"]
  n7["7. End (end)"]
  n8["8. Interested? (conditional)"]
  n9["9. WhatsApp qualification · Urgency (whatsapp)"]
  n10["10. WhatsApp qualification · Offer (whatsapp)"]
  n11["11. WhatsApp application link (whatsapp)"]
  n12["12. Application link (whatsapp)"]
  n13["13. Conversion check (conditional)"]
  n14["14. Delay · 23 hours (delay)"]
  n15["15. Voice AI follow-up (voiceCall)"]
  n16["16. WhatsApp follow-up (whatsapp)"]
  n17["17. Conversion check (conditional)"]
  n18["18. Voice AI follow-up (voiceCall)"]
  n1 -- "next" --> n2
  n2 -- "next" --> n3
  n3 -- "Hot lead   80 " --> n4
  n4 -- "Success" --> n8
  n8 -- "Yes" --> n11
  n8 -- "No" --> n7
  n11 -- "Apply now" --> n13
  n11 -- "Text Reply Received" --> n13
  n11 -- "Timeout" --> n13
  n11 -- "Failure" --> n13
  n13 -- "Converted" --> n7
  n13 -- "Not converted" --> n15
  n15 -- "Success" --> n7
  n3 -- "Warm lead  50 - 80 " --> n5
  n5 -- "Urgency · 50%" --> n9
  n5 -- "Offer · 50%" --> n10
  n9 -- "Talk to an advisor" --> n12
  n9 -- "Text Reply Received" --> n12
  n9 -- "Timeout" --> n12
  n9 -- "Failure" --> n12
  n10 -- "View offer" --> n12
  n10 -- "Not now" --> n12
  n10 -- "Text Reply Received" --> n12
  n10 -- "Timeout" --> n12
  n10 -- "Failure" --> n12
  n12 -- "Apply now" --> n14
  n12 -- "Text Reply Received" --> n14
  n12 -- "Timeout" --> n14
  n12 -- "Failure" --> n14
  n14 -- "next" --> n16
  n16 -- "Text Reply Received" --> n17
  n16 -- "Timeout" --> n17
  n16 -- "Failure" --> n17
  n17 -- "Converted" --> n7
  n17 -- "Not converted" --> n18
  n18 -- "Success" --> n7
  n3 -- "Cold lead   50 " --> n6
  n6 -- "Text Reply Received" --> n7
  n6 -- "Timeout" --> n7
  n6 -- "Failure" --> n7
  n3 -- "Default / else" --> n7
  n8 -- "Default / else" --> n7
  n13 -- "Default / else" --> n7
  n17 -- "Default / else" --> n7
```

## Nodes in flow order

### 1. Start

- Kind: `start`

### 2. Audience

- Kind: `audience` (Audience)
- Subtitle: CSV · new leads
- Source: csv
- File: audience.csv
- Primary key: customer_id
- Phone column: phone
- Columns: `customer_id`, `phone`, `first_name`, `lead_score`, `product`, `preferred_lang`

### 3. Lead score branch

- Kind: `conditional` (Lead score)
- Subtitle: Route on lead_score
- Branch "Hot lead (>80)": `lead_score` greater than 80
- Branch "Warm lead (50 - 80)": `lead_score` between 50 and 80
- Branch "Cold lead (<50)": `lead_score` less than 50
- Default / else: anything that matches no branch
- Outputs: Hot lead (>80), Warm lead (50 - 80), Cold lead (<50), Default / else

### 4. Voice AI qualification

- Kind: `voiceCall` (Voice AI)
- Subtitle: Conversational qualification
- Agent: reactivation_voice
- Input variables: `{{name}}` <- `contact.first_name`, `{{phone}}` <- `contact.phone`
- Calling window: 10:00 to 19:00 Asia/Kolkata (IST)
- Max attempts: 2
- Retry interval: 1 hour
- Outputs: Success, Failure

### 5. A/B split

- Kind: `abSplit` (A/B split)
- Subtitle: Qualification · Urgency vs Offer
- Variants: Urgency 50%, Offer 50%
- Outputs: Urgency · 50%, Offer · 50%

### 6. WhatsApp awareness content

- Kind: `whatsapp` (WhatsApp)
- Subtitle: WhatsApp · awareness
- Template: awareness_v1 (Marketing, TEXT)
- Mode: template
- Body variables: `{{1}}` <- `contact.first_name`
- Outputs: Text Reply Received, Timeout, Failure

### 7. End

- Kind: `end`

### 8. Interested?

- Kind: `conditional` (Interested?)
- Subtitle: Route on call_disposition
- Branch "Yes": `call_disposition` equals interested
- Branch "No": `call_disposition` equals not_interested
- Default / else: anything that matches no branch
- Outputs: Yes, No, Default / else

### 9. WhatsApp qualification · Urgency

- Kind: `whatsapp` (Urgency)
- Subtitle: Variant · Urgency angle
- Template: lead_urgency_v1 (Marketing, TEXT)
- Mode: template
- Body variables: `{{1}}` <- `contact.first_name`
- Outputs: Talk to an advisor, Text Reply Received, Timeout, Failure

### 10. WhatsApp qualification · Offer

- Kind: `whatsapp` (Offer)
- Subtitle: Variant · Offer angle
- Template: lead_offer_v1 (Marketing, TEXT)
- Mode: template
- Body variables: `{{1}}` <- `contact.first_name`
- Outputs: View offer, Not now, Text Reply Received, Timeout, Failure

### 11. WhatsApp application link

- Kind: `whatsapp` (WhatsApp)
- Subtitle: WhatsApp · apply now
- Template: application_link_v1 (Utility, TEXT)
- Mode: template
- Body variables: `{{1}}` <- `contact.first_name`
- Outputs: Apply now, Text Reply Received, Timeout, Failure

### 12. Application link

- Kind: `whatsapp` (Application)
- Subtitle: WhatsApp · apply now
- Template: application_link_v1 (Utility, TEXT)
- Mode: template
- Body variables: `{{1}}` <- `contact.first_name`
- Outputs: Apply now, Text Reply Received, Timeout, Failure

### 13. Conversion check

- Kind: `conditional` (Conversion)
- Subtitle: Route on application_status
- Branch "Converted": `application_status` equals approved
- Branch "Not converted": `application_status` equals pending
- Default / else: anything that matches no branch
- Outputs: Converted, Not converted, Default / else

### 14. Delay · 23 hours

- Kind: `delay` (23 hours)
- Subtitle: Wait 23 hours
- Wait: 23 hours

### 15. Voice AI follow-up

- Kind: `voiceCall` (Voice AI)
- Subtitle: Reattempt · 1 retry
- Agent: reactivation_voice
- Input variables: `{{name}}` <- `contact.first_name`, `{{phone}}` <- `contact.phone`
- Calling window: 10:00 to 19:00 Asia/Kolkata (IST)
- Max attempts: 1
- Retry interval: 1 hour
- Outputs: Success, Failure

### 16. WhatsApp follow-up

- Kind: `whatsapp` (WhatsApp)
- Subtitle: WhatsApp · nudge
- Template: lead_followup_v1 (Utility, TEXT)
- Mode: template
- Body variables: `{{1}}` <- `contact.first_name`
- Outputs: Text Reply Received, Timeout, Failure

### 17. Conversion check

- Kind: `conditional` (Conversion)
- Subtitle: Route on application_status
- Branch "Converted": `application_status` equals approved
- Branch "Not converted": `application_status` equals pending
- Default / else: anything that matches no branch
- Outputs: Converted, Not converted, Default / else

### 18. Voice AI follow-up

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
| 2. Audience | next | 3. Lead score branch |
| 3. Lead score branch | Hot lead (>80) | 4. Voice AI qualification |
| 4. Voice AI qualification | Success | 8. Interested? |
| 8. Interested? | Yes | 11. WhatsApp application link |
| 8. Interested? | No | 7. End |
| 11. WhatsApp application link | Apply now | 13. Conversion check |
| 11. WhatsApp application link | Text Reply Received | 13. Conversion check |
| 11. WhatsApp application link | Timeout | 13. Conversion check |
| 11. WhatsApp application link | Failure | 13. Conversion check |
| 13. Conversion check | Converted | 7. End |
| 13. Conversion check | Not converted | 15. Voice AI follow-up |
| 15. Voice AI follow-up | Success | 7. End |
| 3. Lead score branch | Warm lead (50 - 80) | 5. A/B split |
| 5. A/B split | Urgency · 50% | 9. WhatsApp qualification · Urgency |
| 5. A/B split | Offer · 50% | 10. WhatsApp qualification · Offer |
| 9. WhatsApp qualification · Urgency | Talk to an advisor | 12. Application link |
| 9. WhatsApp qualification · Urgency | Text Reply Received | 12. Application link |
| 9. WhatsApp qualification · Urgency | Timeout | 12. Application link |
| 9. WhatsApp qualification · Urgency | Failure | 12. Application link |
| 10. WhatsApp qualification · Offer | View offer | 12. Application link |
| 10. WhatsApp qualification · Offer | Not now | 12. Application link |
| 10. WhatsApp qualification · Offer | Text Reply Received | 12. Application link |
| 10. WhatsApp qualification · Offer | Timeout | 12. Application link |
| 10. WhatsApp qualification · Offer | Failure | 12. Application link |
| 12. Application link | Apply now | 14. Delay · 23 hours |
| 12. Application link | Text Reply Received | 14. Delay · 23 hours |
| 12. Application link | Timeout | 14. Delay · 23 hours |
| 12. Application link | Failure | 14. Delay · 23 hours |
| 14. Delay · 23 hours | next | 16. WhatsApp follow-up |
| 16. WhatsApp follow-up | Text Reply Received | 17. Conversion check |
| 16. WhatsApp follow-up | Timeout | 17. Conversion check |
| 16. WhatsApp follow-up | Failure | 17. Conversion check |
| 17. Conversion check | Converted | 7. End |
| 17. Conversion check | Not converted | 18. Voice AI follow-up |
| 18. Voice AI follow-up | Success | 7. End |
| 3. Lead score branch | Cold lead (<50) | 6. WhatsApp awareness content |
| 6. WhatsApp awareness content | Text Reply Received | 7. End |
| 6. WhatsApp awareness content | Timeout | 7. End |
| 6. WhatsApp awareness content | Failure | 7. End |
| 3. Lead score branch | Default / else | 7. End |
| 8. Interested? | Default / else | 7. End |
| 13. Conversion check | Default / else | 7. End |
| 17. Conversion check | Default / else | 7. End |

## Channel templates used

### WhatsApp: awareness_v1

| Field | Value |
|---|---|
| Template name | `awareness_v1` |
| Category | Marketing |
| Language | en |
| Header format | TEXT |

Body (max 1,024 characters; must not start or end with a variable):
```text
Hi {{1}}, did you know Paytm Money offers commission-free investing? Here's a quick guide to get you started.
```

Footer (max 60 characters, no variables):
```text
Paytm Money
```

Variables: `{{1}}` (positional; a sample value per variable is required for Meta review).

### WhatsApp: lead_urgency_v1

| Field | Value |
|---|---|
| Template name | `lead_urgency_v1` |
| Category | Marketing |
| Language | en |
| Header format | TEXT |

Body (max 1,024 characters; must not start or end with a variable):
```text
{{1}}, your eligibility for {{2}} expires soon. Speak to an advisor before the window closes.
```

Footer (max 60 characters, no variables):
```text
Paytm Money
```

Buttons:

| # | Type | Text | Value | Click tracking |
|---|---|---|---|---|
| 1 | URL | Talk to an advisor | - | On |

Variables: `{{1}}`, `{{2}}` (positional; a sample value per variable is required for Meta review).

### WhatsApp: lead_offer_v1

| Field | Value |
|---|---|
| Template name | `lead_offer_v1` |
| Category | Marketing |
| Language | en |
| Header format | TEXT |

Body (max 1,024 characters; must not start or end with a variable):
```text
Good news {{1}} — you're pre-approved for {{2}}. View your personalised offer below.
```

Footer (max 60 characters, no variables):
```text
Paytm Money
```

Buttons:

| # | Type | Text | Value | Click tracking |
|---|---|---|---|---|
| 1 | URL | View offer | - | On |
| 2 | Quick Reply | Not now | - | - |

Variables: `{{1}}`, `{{2}}` (positional; a sample value per variable is required for Meta review).

### WhatsApp: application_link_v1

| Field | Value |
|---|---|
| Template name | `application_link_v1` |
| Category | Utility |
| Language | en |
| Header format | TEXT |

Body (max 1,024 characters; must not start or end with a variable):
```text
Hi {{1}}, your {{2}} application is ready to submit. Tap below to complete it in under 2 minutes.
```

Footer (max 60 characters, no variables):
```text
Paytm Money
```

Buttons:

| # | Type | Text | Value | Click tracking |
|---|---|---|---|---|
| 1 | URL | Apply now | - | On |

Variables: `{{1}}`, `{{2}}` (positional; a sample value per variable is required for Meta review).

### WhatsApp: lead_followup_v1

| Field | Value |
|---|---|
| Template name | `lead_followup_v1` |
| Category | Utility |
| Language | en |
| Header format | TEXT |

Body (max 1,024 characters; must not start or end with a variable):
```text
Hi {{1}}, just following up on your {{2}} application. Reply here if you have any questions — we're happy to help.
```

Footer (max 60 characters, no variables):
```text
Paytm Money
```

Variables: `{{1}}`, `{{2}}` (positional; a sample value per variable is required for Meta review).

## Agents used

- `reactivation_voice`

## Build notes

- Read-only catalog graph, shipped with the platform. "Add workflow" clones it into a new journey in Draft status (same nodes, edges, configs and outputs) and opens the Journeys builder on it. The source graph is never mutated.
- Every channel template referenced must exist in the shared template stores (WhatsApp templates are WABA-scoped and Approved-only in the WhatsApp node).
- Node outputs are derived, not hand-authored: WhatsApp branches come from branchable template buttons plus reply / timeout; RCS from every button plus delivered / failed / timeout.
