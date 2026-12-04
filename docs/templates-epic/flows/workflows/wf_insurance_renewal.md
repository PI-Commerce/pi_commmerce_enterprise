# Workflow: BFSI · Insurance Renewal

> Common to every merchant: this starting point is part of the curated Explore catalog (Templates -> Explore). It is read-only in Explore; "Use this" / "Add workflow" always produces the merchant's own copy and never mutates this source.

| Field | Value |
|---|---|
| Explore id | `wf_insurance_renewal` |
| Example graph id | `c_ex4` |
| Campaign name on clone | BFSI · Insurance Renewal |
| Collections | BFSI, Re-engagement |
| Tags | WhatsApp, delay, conditional |
| Graph size | 17 nodes, 40 edges |

## Purpose

Nudge policyholders ahead of renewal, escalate non-responders, and confirm once they pay.

## Flow at a glance

```mermaid
flowchart LR
  n1["1. Start (start)"]
  n2["2. Audience (audience)"]
  n3["3. Premium branch (conditional)"]
  n4["4. Voice AI renewal consultation (voiceCall)"]
  n5["5. A/B split (abSplit)"]
  n6["6. End (end)"]
  n7["7. Renewal link (whatsapp)"]
  n8["8. WhatsApp renewal reminder · Benefits (whatsapp)"]
  n9["9. WhatsApp renewal reminder · Savings (whatsapp)"]
  n10["10. Renewal check (conditional)"]
  n11["11. Delay · 23 hours (delay)"]
  n12["12. Voice AI follow-up (voiceCall)"]
  n13["13. WhatsApp follow-up (whatsapp)"]
  n14["14. SMS renewal reminder (sms)"]
  n15["15. Renewed? (conditional)"]
  n16["16. Voice AI final renewal call (voiceCall)"]
  n17["17. Renewal link (whatsapp)"]
  n1 -- "next" --> n2
  n2 -- "next" --> n3
  n3 -- "  ₹25,000" --> n4
  n4 -- "Success" --> n7
  n7 -- "Renew now" --> n10
  n7 -- "Text Reply Received" --> n10
  n7 -- "Timeout" --> n10
  n7 -- "Failure" --> n10
  n10 -- "Renewed" --> n6
  n10 -- "Not renewed" --> n12
  n12 -- "Success" --> n6
  n3 -- "≤ ₹25,000" --> n5
  n5 -- "Benefits · 50%" --> n8
  n5 -- "Savings · 50%" --> n9
  n8 -- "See benefits" --> n11
  n8 -- "Text Reply Received" --> n11
  n8 -- "Timeout" --> n11
  n8 -- "Failure" --> n11
  n9 -- "Renew & save" --> n11
  n9 -- "Remind me later" --> n11
  n9 -- "Text Reply Received" --> n11
  n9 -- "Timeout" --> n11
  n9 -- "Failure" --> n11
  n11 -- "next" --> n13
  n13 -- "Text Reply Received" --> n14
  n13 -- "Timeout" --> n14
  n13 -- "Failure" --> n14
  n14 -- "Delivered" --> n15
  n14 -- "Failed" --> n15
  n14 -- "Timeout" --> n15
  n15 -- "Yes" --> n6
  n15 -- "No" --> n16
  n16 -- "Success" --> n17
  n17 -- "Renew now" --> n6
  n17 -- "Text Reply Received" --> n6
  n17 -- "Timeout" --> n6
  n17 -- "Failure" --> n6
  n3 -- "Default / else" --> n6
  n10 -- "Default / else" --> n6
  n15 -- "Default / else" --> n6
```

## Nodes in flow order

### 1. Start

- Kind: `start`

### 2. Audience

- Kind: `audience` (Audience)
- Subtitle: CSV · policies expiring in 30 days
- Source: csv
- File: audience.csv
- Primary key: customer_id
- Phone column: phone
- Columns: `customer_id`, `phone`, `first_name`, `premium`, `policy_no`, `expiry_date`

### 3. Premium branch

- Kind: `conditional` (Premium)
- Subtitle: Route on premium
- Branch "> ₹25,000": `premium` greater than 25000
- Branch "≤ ₹25,000": `premium` less than or equal to 25000
- Default / else: anything that matches no branch
- Outputs: > ₹25,000, ≤ ₹25,000, Default / else

### 4. Voice AI renewal consultation

- Kind: `voiceCall` (Voice AI)
- Subtitle: Renewal advisory call
- Agent: reactivation_voice
- Input variables: `{{name}}` <- `contact.first_name`, `{{phone}}` <- `contact.phone`
- Calling window: 10:00 to 19:00 Asia/Kolkata (IST)
- Max attempts: 2
- Retry interval: 1 hour
- Outputs: Success, Failure

### 5. A/B split

- Kind: `abSplit` (A/B split)
- Subtitle: Renewal reminder · Benefits vs Savings
- Variants: Benefits 50%, Savings 50%
- Outputs: Benefits · 50%, Savings · 50%

### 6. End

- Kind: `end`

### 7. Renewal link

- Kind: `whatsapp` (Renewal link)
- Subtitle: WhatsApp · renew now
- Template: renewal_link_v1 (Utility, TEXT)
- Mode: template
- Body variables: `{{1}}` <- `contact.first_name`
- Outputs: Renew now, Text Reply Received, Timeout, Failure

### 8. WhatsApp renewal reminder · Benefits

- Kind: `whatsapp` (Benefits)
- Subtitle: Variant · Benefits angle
- Template: renewal_benefits_v1 (Marketing, TEXT)
- Mode: template
- Body variables: `{{1}}` <- `contact.first_name`
- Outputs: See benefits, Text Reply Received, Timeout, Failure

### 9. WhatsApp renewal reminder · Savings

- Kind: `whatsapp` (Savings)
- Subtitle: Variant · Savings angle
- Template: renewal_savings_v1 (Marketing, TEXT)
- Mode: template
- Body variables: `{{1}}` <- `contact.first_name`
- Outputs: Renew & save, Remind me later, Text Reply Received, Timeout, Failure

### 10. Renewal check

- Kind: `conditional` (Renewal)
- Subtitle: Route on renewal_status
- Branch "Renewed": `renewal_status` equals renewed
- Branch "Not renewed": `renewal_status` equals pending
- Default / else: anything that matches no branch
- Outputs: Renewed, Not renewed, Default / else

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

### 13. WhatsApp follow-up

- Kind: `whatsapp` (WhatsApp)
- Subtitle: WhatsApp · nudge
- Template: renewal_followup_v1 (Utility, TEXT)
- Mode: template
- Body variables: `{{1}}` <- `contact.first_name`
- Outputs: Text Reply Received, Timeout, Failure

### 14. SMS renewal reminder

- Kind: `sms` (SMS renewal)
- Subtitle: SMS · renew now
- Template: renewal_reminder_promo (Promotional, sender PICOMM)
- Variables: `name` <- `contact.first_name`, `plan` <- `contact.policy_no`, `expiry_date` <- `contact.expiry_date`, `discount` <- "10", `link` <- "picomm.in/renew"
- Outputs: Delivered, Failed, Timeout

### 15. Renewed?

- Kind: `conditional` (Renewed?)
- Subtitle: Route on renewal_status
- Branch "Yes": `renewal_status` equals renewed
- Branch "No": `renewal_status` equals pending
- Default / else: anything that matches no branch
- Outputs: Yes, No, Default / else

### 16. Voice AI final renewal call

- Kind: `voiceCall` (Voice AI)
- Subtitle: Final attempt
- Agent: reactivation_voice
- Input variables: `{{name}}` <- `contact.first_name`, `{{phone}}` <- `contact.phone`
- Calling window: 10:00 to 19:00 Asia/Kolkata (IST)
- Max attempts: 2
- Retry interval: 1 hour
- Outputs: Success, Failure

### 17. Renewal link

- Kind: `whatsapp` (Renewal link)
- Subtitle: WhatsApp · renew now
- Template: renewal_link_v1 (Utility, TEXT)
- Mode: template
- Body variables: `{{1}}` <- `contact.first_name`
- Outputs: Renew now, Text Reply Received, Timeout, Failure

## Edges

| From | Branch / output | To |
|---|---|---|
| 1. Start | next | 2. Audience |
| 2. Audience | next | 3. Premium branch |
| 3. Premium branch | > ₹25,000 | 4. Voice AI renewal consultation |
| 4. Voice AI renewal consultation | Success | 7. Renewal link |
| 7. Renewal link | Renew now | 10. Renewal check |
| 7. Renewal link | Text Reply Received | 10. Renewal check |
| 7. Renewal link | Timeout | 10. Renewal check |
| 7. Renewal link | Failure | 10. Renewal check |
| 10. Renewal check | Renewed | 6. End |
| 10. Renewal check | Not renewed | 12. Voice AI follow-up |
| 12. Voice AI follow-up | Success | 6. End |
| 3. Premium branch | ≤ ₹25,000 | 5. A/B split |
| 5. A/B split | Benefits · 50% | 8. WhatsApp renewal reminder · Benefits |
| 5. A/B split | Savings · 50% | 9. WhatsApp renewal reminder · Savings |
| 8. WhatsApp renewal reminder · Benefits | See benefits | 11. Delay · 23 hours |
| 8. WhatsApp renewal reminder · Benefits | Text Reply Received | 11. Delay · 23 hours |
| 8. WhatsApp renewal reminder · Benefits | Timeout | 11. Delay · 23 hours |
| 8. WhatsApp renewal reminder · Benefits | Failure | 11. Delay · 23 hours |
| 9. WhatsApp renewal reminder · Savings | Renew & save | 11. Delay · 23 hours |
| 9. WhatsApp renewal reminder · Savings | Remind me later | 11. Delay · 23 hours |
| 9. WhatsApp renewal reminder · Savings | Text Reply Received | 11. Delay · 23 hours |
| 9. WhatsApp renewal reminder · Savings | Timeout | 11. Delay · 23 hours |
| 9. WhatsApp renewal reminder · Savings | Failure | 11. Delay · 23 hours |
| 11. Delay · 23 hours | next | 13. WhatsApp follow-up |
| 13. WhatsApp follow-up | Text Reply Received | 14. SMS renewal reminder |
| 13. WhatsApp follow-up | Timeout | 14. SMS renewal reminder |
| 13. WhatsApp follow-up | Failure | 14. SMS renewal reminder |
| 14. SMS renewal reminder | Delivered | 15. Renewed? |
| 14. SMS renewal reminder | Failed | 15. Renewed? |
| 14. SMS renewal reminder | Timeout | 15. Renewed? |
| 15. Renewed? | Yes | 6. End |
| 15. Renewed? | No | 16. Voice AI final renewal call |
| 16. Voice AI final renewal call | Success | 17. Renewal link |
| 17. Renewal link | Renew now | 6. End |
| 17. Renewal link | Text Reply Received | 6. End |
| 17. Renewal link | Timeout | 6. End |
| 17. Renewal link | Failure | 6. End |
| 3. Premium branch | Default / else | 6. End |
| 10. Renewal check | Default / else | 6. End |
| 15. Renewed? | Default / else | 6. End |

## Channel templates used

### WhatsApp: renewal_link_v1

| Field | Value |
|---|---|
| Template name | `renewal_link_v1` |
| Category | Utility |
| Language | en |
| Header format | TEXT |

Body (max 1,024 characters; must not start or end with a variable):
```text
Hi {{1}}, your {{2}} policy renews on {{3}}. Renew now to keep your cover active without a break.
```

Footer (max 60 characters, no variables):
```text
Paytm Insurance
```

Buttons:

| # | Type | Text | Value | Click tracking |
|---|---|---|---|---|
| 1 | URL | Renew now | - | On |

Variables: `{{1}}`, `{{2}}`, `{{3}}` (positional; a sample value per variable is required for Meta review).

### WhatsApp: renewal_benefits_v1

| Field | Value |
|---|---|
| Template name | `renewal_benefits_v1` |
| Category | Marketing |
| Language | en |
| Header format | TEXT |

Body (max 1,024 characters; must not start or end with a variable):
```text
{{1}}, renewing your {{2}} keeps your no-claim bonus and adds {{3}} new benefits this year.
```

Footer (max 60 characters, no variables):
```text
Paytm Insurance
```

Buttons:

| # | Type | Text | Value | Click tracking |
|---|---|---|---|---|
| 1 | Quick Reply | See benefits | - | - |

Variables: `{{1}}`, `{{2}}`, `{{3}}` (positional; a sample value per variable is required for Meta review).

### WhatsApp: renewal_savings_v1

| Field | Value |
|---|---|
| Template name | `renewal_savings_v1` |
| Category | Marketing |
| Language | en |
| Header format | TEXT |

Body (max 1,024 characters; must not start or end with a variable):
```text
{{1}}, renew your {{2}} early and save ₹{{3}} this year. Lock in the lower premium now.
```

Footer (max 60 characters, no variables):
```text
Paytm Insurance
```

Buttons:

| # | Type | Text | Value | Click tracking |
|---|---|---|---|---|
| 1 | URL | Renew & save | - | On |
| 2 | Quick Reply | Remind me later | - | - |

Variables: `{{1}}`, `{{2}}`, `{{3}}` (positional; a sample value per variable is required for Meta review).

### WhatsApp: renewal_followup_v1

| Field | Value |
|---|---|
| Template name | `renewal_followup_v1` |
| Category | Utility |
| Language | en |
| Header format | TEXT |

Body (max 1,024 characters; must not start or end with a variable):
```text
Hi {{1}}, a quick reminder that your {{2}} policy is still pending renewal. Let us know if you'd like help.
```

Footer (max 60 characters, no variables):
```text
Paytm Insurance
```

Variables: `{{1}}`, `{{2}}` (positional; a sample value per variable is required for Meta review).

### SMS: renewal_reminder_promo

| Field | Value |
|---|---|
| DLT template id | `1107168421118290043` |
| Category | Promotional |
| Sender | PICOMM |
| PE id | `1101473820000034521` |

```text
Hi {{name}}, your {{plan}} plan expires on {{expiry_date}}. Renew now and save {{discount}}%. Visit {{link}} to continue. - PICOMM
```

## Agents used

- `reactivation_voice`

## Build notes

- Read-only catalog graph, shipped with the platform. "Add workflow" clones it into a new journey in Draft status (same nodes, edges, configs and outputs) and opens the Journeys builder on it. The source graph is never mutated.
- Every channel template referenced must exist in the shared template stores (WhatsApp templates are WABA-scoped and Approved-only in the WhatsApp node).
- Node outputs are derived, not hand-authored: WhatsApp branches come from branchable template buttons plus reply / timeout; RCS from every button plus delivered / failed / timeout.
