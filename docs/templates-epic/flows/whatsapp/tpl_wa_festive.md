# WhatsApp template: Festive offer

> Common to every merchant: this starting point is part of the curated Explore catalog (Templates -> Explore). It is read-only in Explore; "Use this" / "Add workflow" always produces the merchant's own copy and never mutates this source.

| Field | Value |
|---|---|
| Explore id | `tpl_wa_festive` |
| Collections | Marketing & Growth |
| Tags | marketing, offer, image |

## Purpose

Image-header marketing blast with a promo code and shop button.

## Structure

| Field | Value |
|---|---|
| Template name | `festive_offer` |
| Category | Marketing |
| Language | en |
| Header format | IMAGE |

Header media slot: WhatsApp image header. JPG, JPEG, PNG, up to 5 MB, 1.91:1 recommended. The merchant picks or generates it from Templates -> Assets when using this template.

Body (max 1,024 characters; must not start or end with a variable):
```text
Hello {{1}}, celebrate with up to {{2}}% off everything! Use code {{3}} before {{4}}.
```

Footer (max 60 characters, no variables):
```text
Reply STOP to opt out
```

Buttons:

| # | Type | Text | Value | Click tracking |
|---|---|---|---|---|
| 1 | URL | Shop now | - | On |
| 2 | Quick Reply | Not now | - | - |

Variables: `{{1}}`, `{{2}}`, `{{3}}`, `{{4}}` (positional; a sample value per variable is required for Meta review).

## Build notes

- "Use this" switches to Templates -> Channel Templates -> WhatsApp and opens the WhatsApp builder pre-filled as a copy: name `<name>_copy`, status Draft, on the selected WABA, variable samples pre-filled. The merchant edits and submits it for approval as their own template.
- AI Assist, media (Assets / Upload / Generate / URL) and the Links panel are available in the builder exactly as for a new WhatsApp template.
