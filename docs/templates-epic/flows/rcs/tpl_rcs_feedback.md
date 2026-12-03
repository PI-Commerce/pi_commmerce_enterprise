# RCS template: Feedback request card

> Common to every merchant: this starting point is part of the curated Explore catalog (Templates -> Explore). It is read-only in Explore; "Use this" / "Add workflow" always produces the merchant's own copy and never mutates this source.

| Field | Value |
|---|---|
| Explore id | `tpl_rcs_feedback` |
| Collections | Customer Support |
| Tags | rich card, feedback |

## Purpose

Post-delivery CSAT rich card with rate and comment chips.

## Structure

| Field | Value |
|---|---|
| Template name | `feedback_request_card` |
| Type | Rich card |
| Agent | `acme_utility_bot` |

Card title (max 200 characters):
```text
How did we do?
```

Card media: image, vertical. Sample: `https://cdn.picomm.in/rcs/feedback.png`. Provider caps apply (JIO / Netcore-VI: JPG, JPEG, GIF, PNG, up to 2 MB).

Card description (max 2,000 characters):
```text
Hi {{name}}, how was your experience with order {{order_id}}? Your feedback helps us improve.
```

Suggestions (max 4 per card, label max 25 characters):

| # | Type | Label | Value |
|---|---|---|---|
| 1 | REPLY | Rate us | - |
| 2 | REPLY | Leave a comment | - |

Variables: `{{name}}`, `{{order_id}}` (named).

## Build notes

- "Use this" switches to Templates -> Channel Templates -> RCS and opens the RCS builder pre-filled as a copy: name `<name>_copy`, status Pending (submitted to the provider on save). The merchant edits and submits it for approval as their own template.
- AI Assist, media (Assets / Upload / Generate / URL) and the Links panel are available in the builder exactly as for a new RCS template.
