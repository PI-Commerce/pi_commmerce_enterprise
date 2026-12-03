# RCS template: Order tracking card

> Common to every merchant: this starting point is part of the curated Explore catalog (Templates -> Explore). It is read-only in Explore; "Use this" / "Add workflow" always produces the merchant's own copy and never mutates this source.

| Field | Value |
|---|---|
| Explore id | `tpl_rcs_order_track` |
| Collections | Retail & E-commerce |
| Tags | rich card, transactional |

## Purpose

Rich card with a delivery image and live-tracking suggestion chip.

## Structure

| Field | Value |
|---|---|
| Template name | `order_tracking_card` |
| Type | Rich card |
| Agent | `acme_utility_bot` |

Card title (max 200 characters):
```text
Your order is on its way 📦
```

Card media: image, vertical. Sample: `https://cdn.picomm.in/rcs/order-shipped.png`. Provider caps apply (JIO / Netcore-VI: JPG, JPEG, GIF, PNG, up to 2 MB).

Card description (max 2,000 characters):
```text
Hi {{name}}, order {{order_id}} is out for delivery and arrives by {{eta}}. Track it live below.
```

Suggestions (max 4 per card, label max 25 characters):

| # | Type | Label | Value |
|---|---|---|---|
| 1 | URL | Track order | `https://picomm.in/track/{{order_id}}` |
| 2 | REPLY | Change address | - |

Variables: `{{name}}`, `{{order_id}}`, `{{eta}}` (named).

## Build notes

- "Use this" switches to Templates -> Channel Templates -> RCS and opens the RCS builder pre-filled as a copy: name `<name>_copy`, status Pending (submitted to the provider on save). The merchant edits and submits it for approval as their own template.
- AI Assist, media (Assets / Upload / Generate / URL) and the Links panel are available in the builder exactly as for a new RCS template.
