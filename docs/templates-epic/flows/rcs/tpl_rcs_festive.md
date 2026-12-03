# RCS template: Festive sale card

> Common to every merchant: this starting point is part of the curated Explore catalog (Templates -> Explore). It is read-only in Explore; "Use this" / "Add workflow" always produces the merchant's own copy and never mutates this source.

| Field | Value |
|---|---|
| Explore id | `tpl_rcs_festive` |
| Collections | Marketing & Growth, Retail & E-commerce |
| Tags | rich card, offer |

## Purpose

Promotional rich card with shop and visit-store chips.

## Structure

| Field | Value |
|---|---|
| Template name | `festive_sale_card` |
| Type | Rich card |
| Agent | `acme_promo_bot` |

Card title (max 200 characters):
```text
Festive Sale is live, {{name}}! 🎉
```

Card media: image, vertical. Sample: `https://cdn.picomm.in/rcs/festive.jpg`. Provider caps apply (JIO / Netcore-VI: JPG, JPEG, GIF, PNG, up to 2 MB).

Card description (max 2,000 characters):
```text
Up to {{discount}}% off everything. Hurry — the offer ends {{expiry_date}}.
```

Suggestions (max 4 per card, label max 25 characters):

| # | Type | Label | Value |
|---|---|---|---|
| 1 | REPLY | Shop the sale | - |
| 2 | URL | Visit store | `https://picomm.in/shop` |

Variables: `{{name}}`, `{{discount}}`, `{{expiry_date}}` (named).

## Build notes

- "Use this" switches to Templates -> Channel Templates -> RCS and opens the RCS builder pre-filled as a copy: name `<name>_copy`, status Pending (submitted to the provider on save). The merchant edits and submits it for approval as their own template.
- AI Assist, media (Assets / Upload / Generate / URL) and the Links panel are available in the builder exactly as for a new RCS template.
