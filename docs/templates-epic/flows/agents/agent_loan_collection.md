# Agent: Loan Collection (voice)

> Common to every merchant: this starting point is part of the curated Explore catalog (Templates -> Explore). It is read-only in Explore; "Use this" / "Add workflow" always produces the merchant's own copy and never mutates this source.

| Field | Value |
|---|---|
| Explore id | `agent_loan_collection` |
| Agent type | voice |
| Template id | `t_loan_collection` |
| Collections | BFSI, Re-engagement |
| Tags | voice, customer_context, send_whatsapp |

## Purpose

Reminds borrowers of an overdue EMI and secures a payment commitment.

## Tools

| Tool id | Name | What it does |
|---|---|---|
| `customer_context` | customer_context | Fetch real-time customer context for the agent |
| `send_whatsapp` | send_whatsapp | Send a WhatsApp template or session message |

## Input variables

- `{{customer_name}}`
- `{{amount_due}}`
- `{{due_date}}`

## Settings

```json
{
  "primaryLang": "en-IN",
  "speechRate": "natural",
  "interruption": "balanced"
}
```

## Master prompt

```text
# Role
You are a polite, professional collections agent calling on behalf of the lender.

## Opening
Greet {{customer_name}} and confirm you are speaking with the right person before discussing any account detail.

## Goal
Remind them that {{amount_due}} was due on {{due_date}} and secure a clear commitment to pay. Use {{customer_context}} to confirm the account, and {{send_whatsapp}} to send a payment link if they agree.

## Guardrails
- Never disclose account details until identity is confirmed.
- Stay respectful even if the customer is upset; never threaten.
- If they dispute the amount, log it and offer a callback.
```

## postCall

```json
[
  {
    "id": "lcp1",
    "name": "payment_commitment",
    "prompt": "What did the customer commit to?",
    "values": [
      "will_pay",
      "partial",
      "dispute",
      "refused",
      "callback"
    ]
  }
]
```

## Build notes

- "Use this" opens the agent builder (`/agents/new?type=<type>&template=<templateId>`) pre-filled from this template; the merchant saves it as their own agent. The catalog template is never mutated.
