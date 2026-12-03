# RCS template: Payment due (text)

> Common to every merchant: this starting point is part of the curated Explore catalog (Templates -> Explore). It is read-only in Explore; "Use this" / "Add workflow" always produces the merchant's own copy and never mutates this source.

| Field | Value |
|---|---|
| Explore id | `tpl_rcs_payment_due` |
| Collections | BFSI |
| Tags | text, payment |

## Purpose

Plain-text RCS payment reminder with pay and help chips.

## Structure

| Field | Value |
|---|---|
| Template name | `payment_due_text` |
| Type | Text |
| Agent | `acme_utility_bot` |

Body (max 3,072 characters):
```text
Hi {{name}}, your payment of ₹{{amount}} for {{plan}} is due on {{due_date}}. Pay now to stay active.
```

Suggestions (max 4 per card, label max 25 characters):

| # | Type | Label | Value |
|---|---|---|---|
| 1 | URL | Pay now | `https://picomm.in/pay/{{plan}}` |
| 2 | REPLY | Need help | - |

Variables: `{{name}}`, `{{amount}}`, `{{plan}}`, `{{due_date}}` (named).

## Build notes

- "Use this" switches to Templates -> Channel Templates -> RCS and opens the RCS builder pre-filled as a copy: name `<name>_copy`, status Pending (submitted to the provider on save). The merchant edits and submits it for approval as their own template.
- AI Assist, media (Assets / Upload / Generate / URL) and the Links panel are available in the builder exactly as for a new RCS template.
