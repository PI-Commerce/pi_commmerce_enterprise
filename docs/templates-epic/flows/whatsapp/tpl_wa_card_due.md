# WhatsApp template: Card payment due

> Common to every merchant: this starting point is part of the curated Explore catalog (Templates -> Explore). It is read-only in Explore; "Use this" / "Add workflow" always produces the merchant's own copy and never mutates this source.

| Field | Value |
|---|---|
| Explore id | `tpl_wa_card_due` |
| Collections | BFSI |
| Tags | utility, payment |

## Purpose

Credit-card bill reminder with pay and autopay actions.

## Structure

| Field | Value |
|---|---|
| Template name | `card_payment_due` |
| Category | Utility |
| Language | en |
| Header format | TEXT |

Body (max 1,024 characters; must not start or end with a variable):
```text
Hi {{1}}, your credit card bill of ₹{{2}} is due on {{3}}. Please pay in time to avoid charges.
```

Footer (max 60 characters, no variables):
```text
Paytm
```

Buttons:

| # | Type | Text | Value | Click tracking |
|---|---|---|---|---|
| 1 | URL | Pay bill | - | On |
| 2 | Quick Reply | Set autopay | - | - |

Variables: `{{1}}`, `{{2}}`, `{{3}}` (positional; a sample value per variable is required for Meta review).

## Build notes

- "Use this" switches to Templates -> Channel Templates -> WhatsApp and opens the WhatsApp builder pre-filled as a copy: name `<name>_copy`, status Draft, on the selected WABA, variable samples pre-filled. The merchant edits and submits it for approval as their own template.
- AI Assist, media (Assets / Upload / Generate / URL) and the Links panel are available in the builder exactly as for a new WhatsApp template.
