# WhatsApp template: Account OTP

> Common to every merchant: this starting point is part of the curated Explore catalog (Templates -> Explore). It is read-only in Explore; "Use this" / "Add workflow" always produces the merchant's own copy and never mutates this source.

| Field | Value |
|---|---|
| Explore id | `tpl_wa_otp` |
| Collections | Authentication |
| Tags | authentication, otp |

## Purpose

Authentication template delivering a one-time verification code.

## Structure

| Field | Value |
|---|---|
| Template name | `account_otp` |
| Category | Authentication |
| Language | en |
| Header format | TEXT |

Body (max 1,024 characters; must not start or end with a variable):
```text
Your verification code is {{1}}. It expires in {{2}} minutes. Never share this code with anyone.
```

Buttons:

| # | Type | Text | Value | Click tracking |
|---|---|---|---|---|
| 1 | Quick Reply | Copy code | - | - |

Variables: `{{1}}`, `{{2}}` (positional; a sample value per variable is required for Meta review).

## Build notes

- "Use this" switches to Templates -> Channel Templates -> WhatsApp and opens the WhatsApp builder pre-filled as a copy: name `<name>_copy`, status Draft, on the selected WABA, variable samples pre-filled. The merchant edits and submits it for approval as their own template.
- AI Assist, media (Assets / Upload / Generate / URL) and the Links panel are available in the builder exactly as for a new WhatsApp template.
