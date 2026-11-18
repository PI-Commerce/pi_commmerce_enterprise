# EPIC + Stories: AI Agents (Pi Canvas)

> House style note (follow for every issue below): no emojis, no em/en dashes
> (use a plain hyphen `-` or a colon `:`). Each **Summary** is one plain line.
> Each **Description** is one markdown block you paste into the Jira editor.
> Parent initiative to file under: PICOM-4756.
> This surface is a seeded front-end prototype (React 19 / TanStack Start /
> Tailwind / shadcn-Radix, Cloudflare Workers). There is no live backend: data is
> mocked and version/edit state persists only for the browser session. Where a
> requirement implies a backend contract, treat it as the behaviour the UI is
> built against, to be honoured when the real services land.

---

## EPIC

### Summary

```
AI Agents: build, configure, version, test, and reuse voice and chat agents
```

### Description

```markdown
## What this epic delivers

A self-contained "Agents" area where a merchant builds reusable voice and chat
agents once and wires them into any campaign on the canvas or calls them from the
Send API. An agent bundles a master prompt, a knowledge base, attached tools,
typed input variables, post-call analysis fields, and channel-specific settings
(voice or chat). Every agent is versioned: edits land as a draft, publishing
promotes the draft to the one live version, and any older version can be reverted
to. Agents can be tested before they go live by a simulated web call, a test phone
call, or a simulated chat.

> Why this exists: agent logic (prompt, tools, voice, guardrails) was previously
> trapped inside individual campaign nodes and could not be reused, versioned, or
> tested on its own. Pulling it into a first-class "Agents" library lets a team
> author an agent once, iterate on it safely behind a draft, and reuse the same
> live agent across many campaigns and the Send API.

## Scope of this epic

| # | Story | Area |
|---|-------|------|
| S1 | Agent library: list, search, filter, and lifecycle actions | List / landing |
| S2 | Voice agent: end-to-end build (create, author, voice settings, test by call) | Voice agent |
| S3 | Chat agent: end-to-end build (create, author, chat settings, test by chat) | Chat agent |
| S4 | Tools: shared registry, HTTP/MCP editor, and left-nav placement | Tools |
| S5 | Versioning (draft, publish, revert) and version visibility in Analytics | Versions |
| S6 | Campaign agent nodes (Voice Call + WhatsApp AI Chat): pick agent, map variables and tools, auto-run the live version | Workflow node |

## How the stories relate

- S2 (Voice) and S3 (Chat) are the two end-to-end "build an agent" stories, one
  per agent type. Each owns its own creation templates, channel settings, and test
  surface, because those differ sharply by type.
- The prompt / knowledge base / input-variable / post-call authoring surface is
  identical for both types. It is documented in full in S2 and referenced from S3
  so there is one source of truth and no duplication.
- S1 (library), S4 (tools), and S5 (versioning) are shared platform capabilities
  used by both agent types.
- S6 is where a published agent is consumed on the campaign canvas, by the two
  agent-running nodes (Voice Call and WhatsApp AI Chat Agent). It depends on S2/S3
  (an agent exists to pick) and S5 (versioning: each node always runs the agent's
  live version automatically, and never a draft - there is no version picker on the
  canvas).

## Core concepts (shared vocabulary)

- Agent: a reusable voice or chat worker. Has exactly one `type` (`voice` or
  `chat`), a `status` (`live` / `draft` / `paused`), and a stack of immutable
  versions. The Agents list surfaces status as just Active (status is `live`) or
  Inactive (status is `draft` or `paused`). Note that `archived` is a version
  state, not an agent status (see Version).
- Version: a numbered snapshot (v1, v2, v3...). Each version has a state: exactly
  one is `active` (serving), at most one `draft` exists at a time, and older ones
  are `archived`. These version states are distinct from the agent's status above.
- Master prompt: the agent's core instructions. Supports inline `@tool` mentions
  and `{{variable}}` mentions.
- Tool: an HTTP API or MCP server the agent can call. Referenced in prompts as
  `@handle`. Lives in a shared tool registry, reusable across agents.
- Input variable: a typed value supplied per run (CSV column, API payload, or
  test value). Referenced in prompts as `{{name}}`.
- Post-call analysis variable: a value extracted from the transcript after the
  call or chat ends, optionally constrained to an enum.
- Knowledge base: free-form reference material the agent can draw on; also
  supports `@tool` and `{{variable}}` mentions.

## Out of scope for this epic

- A/B testing or experimentation across agent versions.
- Agent-level analytics dashboards beyond the Voice version selector in S5.
- Bulk import/export of agents or tools.
- Role-based access control on who may publish vs edit.
- Live model wiring: the test surfaces are simulations (S2/S3).

## Success measure

A merchant can create a voice or chat agent from scratch or a template, author a
prompt that references at least one tool and one input variable, add knowledge and
post-call fields, configure channel settings, save a draft, test it, publish it
live, and later revert to a prior version, without leaving the Agents area and
without writing any code.
```

---

