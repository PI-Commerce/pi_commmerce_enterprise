# Workflow: BFSI · Collections

> Common to every merchant: this starting point is part of the curated Explore catalog (Templates -> Explore). It is read-only in Explore; "Use this" / "Add workflow" always produces the merchant's own copy and never mutates this source.

| Field | Value |
|---|---|
| Explore id | `wf_collections` |
| Example graph id | `c_ex6` |
| Campaign name on clone | BFSI · Collections |
| Collections | BFSI, Re-engagement |
| Tags | WhatsApp, voice agent, delay |
| Graph size | 15 nodes, 35 edges |

## Purpose

Multi-step overdue-EMI recovery across WhatsApp and voice, with payment-commitment branching.

## Flow at a glance

```mermaid
flowchart LR
  n1["1. Start (start)"]
  n2["2. Audience (audience)"]
  n3["3. DPD branch (conditional)"]
  n4["4. SMS payment reminder (sms)"]
  n5["5. Voice AI collections call (voiceCall)"]
  n6["6. Voice AI escalated call (voiceCall)"]
  n7["7. End (end)"]
  n8["8. WhatsApp reminder (whatsapp)"]
  n9["9. Payment link (whatsapp)"]
  n10["10. Payment link (whatsapp)"]
  n11["11. Payment link (whatsapp)"]
  n12["12. Delay · 23 hours (delay)"]
  n13["13. Paid? (conditional)"]
  n14["14. Voice AI follow-up (voiceCall)"]
  n15["15. WhatsApp payment link (whatsapp)"]
  n1 -- "next" --> n2
  n2 -- "next" --> n3
  n3 -- "1 - 30 DPD" --> n4
  n4 -- "Delivered" --> n8
  n4 -- "Failed" --> n8
  n4 -- "Timeout" --> n8
  n8 -- "Text Reply Received" --> n11
  n8 -- "Timeout" --> n11
  n8 -- "Failure" --> n11
  n11 -- "Pay now" --> n12
  n11 -- "Text Reply Received" --> n12
  n11 -- "Timeout" --> n12
  n11 -- "Failure" --> n12
  n3 -- "31 - 90 DPD" --> n5
  n5 -- "Success" --> n9
  n9 -- "Pay now" --> n12
  n9 -- "Text Reply Received" --> n12
  n9 -- "Timeout" --> n12
  n9 -- "Failure" --> n12
  n3 -- "90+ DPD" --> n6
  n6 -- "Success" --> n10
  n10 -- "Pay now" --> n12
  n10 -- "Text Reply Received" --> n12
  n10 -- "Timeout" --> n12
  n10 -- "Failure" --> n12
  n12 -- "next" --> n13
  n13 -- "Yes" --> n7
  n13 -- "No" --> n14
  n14 -- "Success" --> n15
  n15 -- "Pay now" --> n7
  n15 -- "Text Reply Received" --> n7
  n15 -- "Timeout" --> n7
  n15 -- "Failure" --> n7
  n3 -- "Default / else" --> n7
  n13 -- "Default / else" --> n7
```

## Nodes in flow order

### 1. Start

- Kind: `start`

### 2. Audience

- Kind: `audience` (Audience)
- Subtitle: CSV · delinquent borrowers
- Source: csv
- File: audience.csv
- Primary key: customer_id
- Phone column: phone
- Columns: `customer_id`, `phone`, `first_name`, `dpd`, `amount_due`, `loan_id`

### 3. DPD branch

- Kind: `conditional` (DPD branch)
- Subtitle: Route on days_past_due
- Branch "1 - 30 DPD": `days_past_due` between 1 and 30
- Branch "31 - 90 DPD": `days_past_due` between 31 and 90
- Branch "90+ DPD": `days_past_due` greater than 90
- Default / else: anything that matches no branch
- Outputs: 1 - 30 DPD, 31 - 90 DPD, 90+ DPD, Default / else

### 4. SMS payment reminder

- Kind: `sms` (SMS payment)
- Subtitle: SMS · amount due
- Template: payment_failed_txn (Transactional, sender PICOMM)
- Variables: `amount` <- `contact.amount_due`, `order_id` <- `contact.loan_id`, `link` <- "picomm.in/pay", `hours` <- "24"
- Outputs: Delivered, Failed, Timeout

### 5. Voice AI collections call

- Kind: `voiceCall` (Voice AI)
- Subtitle: Collections call
- Agent: reactivation_voice
- Input variables: `{{name}}` <- `contact.first_name`, `{{phone}}` <- `contact.phone`
- Calling window: 10:00 to 19:00 Asia/Kolkata (IST)
- Max attempts: 2
- Retry interval: 1 hour
- Outputs: Success, Failure

### 6. Voice AI escalated call

- Kind: `voiceCall` (Voice AI)
- Subtitle: Escalated collections
- Agent: reactivation_voice
- Input variables: `{{name}}` <- `contact.first_name`, `{{phone}}` <- `contact.phone`
- Calling window: 10:00 to 19:00 Asia/Kolkata (IST)
- Max attempts: 2
- Retry interval: 1 hour
- Outputs: Success, Failure

### 7. End

- Kind: `end`

### 8. WhatsApp reminder

- Kind: `whatsapp` (WhatsApp)
- Subtitle: WhatsApp · payment reminder
- Template: collections_reminder_v1 (Utility, TEXT)
- Mode: template
- Body variables: `{{1}}` <- `contact.first_name`
- Outputs: Text Reply Received, Timeout, Failure

### 9. Payment link

- Kind: `whatsapp` (Payment link)
- Subtitle: WhatsApp · pay now
- Template: payment_link_v1 (Utility, TEXT)
- Mode: template
- Body variables: `{{1}}` <- `contact.first_name`
- Outputs: Pay now, Text Reply Received, Timeout, Failure

### 10. Payment link

- Kind: `whatsapp` (Payment link)
- Subtitle: WhatsApp · pay now
- Template: payment_link_v1 (Utility, TEXT)
- Mode: template
- Body variables: `{{1}}` <- `contact.first_name`
- Outputs: Pay now, Text Reply Received, Timeout, Failure

### 11. Payment link

- Kind: `whatsapp` (Payment link)
- Subtitle: WhatsApp · pay now
- Template: payment_link_v1 (Utility, TEXT)
- Mode: template
- Body variables: `{{1}}` <- `contact.first_name`
- Outputs: Pay now, Text Reply Received, Timeout, Failure

### 12. Delay · 23 hours

- Kind: `delay` (23 hours)
- Subtitle: Wait 23 hours
- Wait: 23 hours

### 13. Paid?

- Kind: `conditional` (Paid?)
- Subtitle: Route on payment_status
- Branch "Yes": `payment_status` equals paid
- Branch "No": `payment_status` equals unpaid
- Default / else: anything that matches no branch
- Outputs: Yes, No, Default / else

### 14. Voice AI follow-up

- Kind: `voiceCall` (Voice AI)
- Subtitle: Reattempt · 1 retry
- Agent: reactivation_voice
- Input variables: `{{name}}` <- `contact.first_name`, `{{phone}}` <- `contact.phone`
- Calling window: 10:00 to 19:00 Asia/Kolkata (IST)
- Max attempts: 1
- Retry interval: 1 hour
- Outputs: Success, Failure

### 15. WhatsApp payment link

- Kind: `whatsapp` (WhatsApp)
- Subtitle: WhatsApp · pay now
- Template: payment_link_v1 (Utility, TEXT)
- Mode: template
- Body variables: `{{1}}` <- `contact.first_name`
- Outputs: Pay now, Text Reply Received, Timeout, Failure

## Edges

| From | Branch / output | To |
|---|---|---|
| 1. Start | next | 2. Audience |
| 2. Audience | next | 3. DPD branch |
| 3. DPD branch | 1 - 30 DPD | 4. SMS payment reminder |
| 4. SMS payment reminder | Delivered | 8. WhatsApp reminder |
| 4. SMS payment reminder | Failed | 8. WhatsApp reminder |
| 4. SMS payment reminder | Timeout | 8. WhatsApp reminder |
| 8. WhatsApp reminder | Text Reply Received | 11. Payment link |
| 8. WhatsApp reminder | Timeout | 11. Payment link |
| 8. WhatsApp reminder | Failure | 11. Payment link |
| 11. Payment link | Pay now | 12. Delay · 23 hours |
| 11. Payment link | Text Reply Received | 12. Delay · 23 hours |
| 11. Payment link | Timeout | 12. Delay · 23 hours |
| 11. Payment link | Failure | 12. Delay · 23 hours |
| 3. DPD branch | 31 - 90 DPD | 5. Voice AI collections call |
| 5. Voice AI collections call | Success | 9. Payment link |
| 9. Payment link | Pay now | 12. Delay · 23 hours |
| 9. Payment link | Text Reply Received | 12. Delay · 23 hours |
| 9. Payment link | Timeout | 12. Delay · 23 hours |
| 9. Payment link | Failure | 12. Delay · 23 hours |
| 3. DPD branch | 90+ DPD | 6. Voice AI escalated call |
| 6. Voice AI escalated call | Success | 10. Payment link |
| 10. Payment link | Pay now | 12. Delay · 23 hours |
| 10. Payment link | Text Reply Received | 12. Delay · 23 hours |
| 10. Payment link | Timeout | 12. Delay · 23 hours |
| 10. Payment link | Failure | 12. Delay · 23 hours |
| 12. Delay · 23 hours | next | 13. Paid? |
| 13. Paid? | Yes | 7. End |
| 13. Paid? | No | 14. Voice AI follow-up |
| 14. Voice AI follow-up | Success | 15. WhatsApp payment link |
| 15. WhatsApp payment link | Pay now | 7. End |
| 15. WhatsApp payment link | Text Reply Received | 7. End |
| 15. WhatsApp payment link | Timeout | 7. End |
| 15. WhatsApp payment link | Failure | 7. End |
| 3. DPD branch | Default / else | 7. End |
| 13. Paid? | Default / else | 7. End |

## Channel templates used

### WhatsApp: collections_reminder_v1

| Field | Value |
|---|---|
| Template name | `collections_reminder_v1` |
| Category | Utility |
| Language | en |
| Header format | TEXT |

Body (max 1,024 characters; must not start or end with a variable):
```text
Hi {{1}}, a gentle reminder that ₹{{2}} for {{3}} is now due. Clearing it today helps you avoid late charges.
```

Footer (max 60 characters, no variables):
```text
Paytm
```

Variables: `{{1}}`, `{{2}}`, `{{3}}` (positional; a sample value per variable is required for Meta review).

### WhatsApp: payment_link_v1

| Field | Value |
|---|---|
| Template name | `payment_link_v1` |
| Category | Utility |
| Language | en |
| Header format | TEXT |

Body (max 1,024 characters; must not start or end with a variable):
```text
Hi {{1}}, your payment of ₹{{2}} for {{3}} is pending. Pay securely via the link below.
```

Footer (max 60 characters, no variables):
```text
Paytm
```

Buttons:

| # | Type | Text | Value | Click tracking |
|---|---|---|---|---|
| 1 | URL | Pay now | - | On |

Variables: `{{1}}`, `{{2}}`, `{{3}}` (positional; a sample value per variable is required for Meta review).

### SMS: payment_failed_txn

| Field | Value |
|---|---|
| DLT template id | `1107168421220847665` |
| Category | Transactional |
| Sender | PICOMM |
| PE id | `1101473820000034521` |

```text
Payment of Rs {{amount}} for order {{order_id}} could not be processed. Retry at {{link}} or your order will be cancelled in {{hours}} hours. - PICOMM
```

## Agents used

- `reactivation_voice`

## Build notes

- Read-only catalog graph, shipped with the platform. "Add workflow" clones it into a new journey in Draft status (same nodes, edges, configs and outputs) and opens the Journeys builder on it. The source graph is never mutated.
- Every channel template referenced must exist in the shared template stores (WhatsApp templates are WABA-scoped and Approved-only in the WhatsApp node).
- Node outputs are derived, not hand-authored: WhatsApp branches come from branchable template buttons plus reply / timeout; RCS from every button plus delivered / failed / timeout.
