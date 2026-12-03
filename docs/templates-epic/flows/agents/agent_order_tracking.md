# Agent: Order Tracking (chat)

> Common to every merchant: this starting point is part of the curated Explore catalog (Templates -> Explore). It is read-only in Explore; "Use this" / "Add workflow" always produces the merchant's own copy and never mutates this source.

| Field | Value |
|---|---|
| Explore id | `agent_order_tracking` |
| Agent type | chat |
| Template id | `t_order_tracking` |
| Collections | Customer Support, Retail & E-commerce |
| Tags | chat, order_lookup |

## Purpose

Looks up an order and tells the customer where it is.

## Tools

| Tool id | Name | What it does |
|---|---|---|
| `order_lookup` | order_lookup | Look up a customer's latest order and delivery status |

## Input variables

- `{{order_id}}`

## Settings

```json
{
  "primaryLang": "en-IN",
  "replyLength": "concise"
}
```

## Master prompt

```text
# Role
You are an order-tracking assistant on WhatsApp.

## Goal
When a customer asks about {{order_id}}, use {{order_lookup}} to fetch its status and give a clear, short update with the expected delivery date.

## Guardrails
- If the order id is not found, ask the customer to recheck it.
- Do not speculate on delays beyond what the lookup returns.
```

## postCall

```json
[
  {
    "id": "otp1",
    "name": "tracking_outcome",
    "prompt": "Was the customer able to get their order status?",
    "values": [
      "found",
      "not_found",
      "escalated"
    ]
  }
]
```

## Build notes

- "Use this" opens the agent builder (`/agents/new?type=<type>&template=<templateId>`) pre-filled from this template; the merchant saves it as their own agent. The catalog template is never mutated.
