# WhatsApp template: Win-back offer

> Common to every merchant: this starting point is part of the curated Explore catalog (Templates -> Explore). It is read-only in Explore; "Use this" / "Add workflow" always produces the merchant's own copy and never mutates this source.

| Field | Value |
|---|---|
| Explore id | `tpl_wa_winback` |
| Collections | Re-engagement, Marketing & Growth |
| Tags | marketing, offer |

## Purpose

Re-engagement message with a comeback discount code.

## Structure

| Field | Value |
|---|---|
| Template name | `winback_offer` |
| Category | Marketing |
| Language | en |
| Header format | TEXT |

Body (max 1,024 characters; must not start or end with a variable):
```text
We miss you, {{1}}! Here's {{2}}% off your next order — just for coming back. Use code {{3}}.
```

Footer (max 60 characters, no variables):
```text
Reply STOP to opt out
```

Buttons:

| # | Type | Text | Value | Click tracking |
|---|---|---|---|---|
| 1 | URL | Claim offer | - | On |
| 2 | Quick Reply | No thanks | - | - |

Variables: `{{1}}`, `{{2}}`, `{{3}}` (positional; a sample value per variable is required for Meta review).

## Build notes

- "Use this" switches to Templates -> Channel Templates -> WhatsApp and opens the WhatsApp builder pre-filled as a copy: name `<name>_copy`, status Draft, on the selected WABA, variable samples pre-filled. The merchant edits and submits it for approval as their own template.
- AI Assist, media (Assets / Upload / Generate / URL) and the Links panel are available in the builder exactly as for a new WhatsApp template.
