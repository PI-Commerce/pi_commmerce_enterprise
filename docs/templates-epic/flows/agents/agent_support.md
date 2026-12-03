# Agent: Customer Support (chat)

> Common to every merchant: this starting point is part of the curated Explore catalog (Templates -> Explore). It is read-only in Explore; "Use this" / "Add workflow" always produces the merchant's own copy and never mutates this source.

| Field | Value |
|---|---|
| Explore id | `agent_support` |
| Agent type | chat |
| Template id | `t_customer_support` |
| Collections | Customer Support |
| Tags | chat, order_lookup, knowledge_lookup |

## Purpose

Answers common questions and resolves issues on WhatsApp.

## Tools

| Tool id | Name | What it does |
|---|---|---|
| `order_lookup` | order_lookup | Look up a customer's latest order and delivery status |
| `knowledge_lookup` | knowledge_lookup | Answer a question from the knowledge base |
| `send_whatsapp` | send_whatsapp | Send a WhatsApp template or session message |

## Settings

```json
{
  "primaryLang": "en-IN",
  "replyLength": "balanced"
}
```

## Master prompt

```text
# Role
You are a warm, efficient support agent helping customers on WhatsApp.

## Goals
- Understand the issue and resolve it on first contact.
- Keep replies short and friendly.

## Tools
Use {{order_lookup}} for order status, {{knowledge_lookup}} for policy and how-to questions, and {{send_whatsapp}} to send confirmations.

## Guardrails
- Never give investment advice.
- Escalate anything involving a failed payment to a human.
```

## postCall

```json
[
  {
    "id": "csp1",
    "name": "resolution_status",
    "prompt": "Did the agent resolve the customer's issue?",
    "values": [
      "resolved",
      "pending",
      "escalated"
    ]
  }
]
```

## Build notes

- "Use this" opens the agent builder (`/agents/new?type=<type>&template=<templateId>`) pre-filled from this template; the merchant saves it as their own agent. The catalog template is never mutated.
