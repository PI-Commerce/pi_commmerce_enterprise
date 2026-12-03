# Agent: Lead Qualification (voice)

> Common to every merchant: this starting point is part of the curated Explore catalog (Templates -> Explore). It is read-only in Explore; "Use this" / "Add workflow" always produces the merchant's own copy and never mutates this source.

| Field | Value |
|---|---|
| Explore id | `agent_lead_qual` |
| Agent type | voice |
| Template id | `t_lead_qualification` |
| Collections | BFSI |
| Tags | voice, crm_query |

## Purpose

Qualifies an inbound lead against budget, intent, and timeline.

## Tools

| Tool id | Name | What it does |
|---|---|---|
| `crm_query` | crm_query | Look up a customer's CRM profile and segment |

## Input variables

- `{{lead_name}}`
- `{{product_interest}}`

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
You are a friendly sales qualifier calling a new lead.

## Opening
Greet {{lead_name}} and reference their interest in {{product_interest}}.

## Goal
Qualify the lead on three things: budget, decision authority, and timeline. Keep it conversational, not an interrogation. Use {{crm_query}} to pull any prior context.

## Guardrails
- Do not quote final pricing; route pricing questions to a human.
- Respect a 'not interested' and close politely.
```

## postCall

```json
[
  {
    "id": "lqp1",
    "name": "lead_quality",
    "prompt": "How well does the lead qualify?",
    "values": [
      "hot",
      "warm",
      "cold"
    ]
  }
]
```

## Build notes

- "Use this" opens the agent builder (`/agents/new?type=<type>&template=<templateId>`) pre-filled from this template; the merchant saves it as their own agent. The catalog template is never mutated.
