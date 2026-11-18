## S6 - Campaign agent nodes (Voice Call + WhatsApp AI Chat Agent): pick agent, map variables and tools, auto-run the live version

### Summary

```
Agent nodes (Voice Call + WhatsApp AI Chat Agent): select agent, map variables and tool inputs; the node auto-runs the live version. Voice adds one or more outbound numbers (multi-select); no BM/WABA on the node.
```

### Description

```markdown
## Story

As a merchant building a campaign on the canvas, I want the two agent-consuming
nodes - the Voice Call node and the WhatsApp AI Chat Agent node - to let me pick
which agent runs, map its input variables and its tools' inputs to this campaign's
data, and automatically use that agent's live (published) version without my having
to choose one, so that a launched run uses whatever build is currently live, with
the right data wired in, and never runs a draft. The Voice Call node additionally
dials from one or more chosen outbound numbers (so a run can spread its calls across
several lines); the chat node needs no number at all.

## Context

Agents are authored, versioned, and published in the Agents area (S2 for voice, S3
for chat). The campaign canvas is where a published agent is consumed, and there
are exactly two nodes that do so:

- Voice Call (`voiceCall`): runs a voice agent, places an outbound phone call, and
  so picks the telephony number it calls from.
- WhatsApp AI Chat Agent (`aiChat`): runs a chat agent and replies inside the
  WhatsApp session, so it has no outbound number.

Both nodes share the same core wiring: pick the agent, map its input variables to
campaign data, and map its tools' inputs to campaign data. Two things that might be
expected on these nodes deliberately do not live here. First, version selection:
versioning is an Agents-area concern (S5), and each node always runs the agent's
current live version, resolved at launch - keeping version selection off the canvas
means a campaign automatically benefits from the latest published build and can
never be pinned to a stale or draft version. Second, the Business Manager (BM) and
WABA: the WABA the whole workflow sends from is pinned once on the Audience node
(workflow-scoped) and reused by every WhatsApp Template node; the agent nodes do
not re-pick it. The Voice Call node's outbound number is a plain telephony number,
not a WABA.

## How it works today (prototype)

- The Voice Call node config has an Agent section with a voice-agent picker, a
  variable mapping (`voiceVarMap`), a tool-input mapping (`toolInputMap`), an
  "Outbound number" picker (currently a single `phoneNumberId` from the seeded
  number list; this story makes it multi-select), a call window, and retry settings.
- The WhatsApp AI Chat Agent node config has an Agent section with a chat-agent
  picker (`chatAgent`), a variable mapping (`chatVarMap`), and a tool-input mapping
  (`toolInputMap`). It has no outbound number.
- Neither node has a version selector and neither needs one: each resolves the
  agent's canonical live record via `resolveAgent()` at run time, so the run always
  executes whatever version is currently live. A draft is never run from a campaign.
- Neither agent node picks a BM or WABA. The BM + WABA the workflow sends from live
  on the Audience node (`audienceBmId` / `audienceWabaId`), picked once and reused
  by the WhatsApp Template nodes.

## Requirements

R1 - Two consumption nodes, one shared pattern. Both the Voice Call node (uses a
voice agent) and the WhatsApp AI Chat Agent node (uses a chat agent) consume a
published agent from the registry. Both share: an agent picker, variable mapping,
tool-input mapping, and auto-run of the live version. Node-specific extras (outbound
number, call window, retry) apply only to the Voice Call node.

R2 - Agent picker (shared, existing). Each node has a required agent picker filtered
to the matching type (voice agents for Voice Call, chat agents for WhatsApp AI Chat
Agent). Selecting an agent enables the variable mapping and tool-input mapping
sections. Changing the agent reloads those sections for the newly chosen agent.

R3 - Auto-run the live version (shared, no picker). Neither node exposes a version
selector. Each always runs the selected agent's live (active) version, resolved at
launch. If the agent is later republished with a newer live version, runs launched
afterward use the new version automatically with no change to the node; a draft is
never selectable or runnable from the canvas.

R4 - Variable mapping (shared, existing). For each of the selected agent's input
variables, the node lets the operator bind a value (audience/CSV column, constant,
or upstream value). Gated on agent selection and persisted in node config
(`voiceVarMap` for Voice Call, `chatVarMap` for WhatsApp AI Chat Agent).

R5 - Tool-input mapping (shared, existing). For each tool attached to the selected
agent, the node lets the operator map the tool's non-constant inputs to an audience
column or a constant. Tools are attached to the agent in the builder by prompt
mention (S2/S3); the node does not add or remove tools, it only maps their inputs
for this campaign. Gated on agent selection and persisted in node config
(`toolInputMap`).

R6 - Outbound numbers (Voice Call only, multi-select). The Voice Call node picks one
or more outbound telephony numbers it dials from (a multi-select over the seeded
number list). Each selected number shows as a removable chip/tag, with a
select-all/clear affordance and a count of how many are selected. When more than one
is chosen, the run distributes its outbound calls across the selected numbers (the
distribution policy itself is a backend concern; the node's job is to pin the set).
These are telephony numbers, not WhatsApp numbers or WABAs, and there is no BM ->
WABA -> number hierarchy on the node. The WhatsApp AI Chat Agent node has no
outbound-number control: replies happen inside the WhatsApp session.

R7 - No BM/WABA on the agent node. Neither agent node picks a Business Manager or a
WABA. The WABA the workflow sends from is pinned once, workflow-scoped, on the
Audience node (`audienceBmId` / `audienceWabaId`) and reused by WhatsApp Template
nodes; the agent nodes never re-select it.

R8 - Call window and retry (Voice Call only). The Voice Call node keeps its call
window (start / end / timezone) and retry (max attempts / interval) settings, gated
on agent selection. The WhatsApp AI Chat Agent node has no call window or retry.

R9 - Required and validated. The Voice Call node is valid when its agent is set and
at least one outbound number is selected; the WhatsApp AI Chat Agent node is valid
when its agent is set. Variable and tool-input maps follow existing node validation.
An incomplete
node marks the campaign as not ready to launch, consistent with how other required
node fields are validated. No version field is required, because the version is
resolved automatically.

## Out of scope

- Selecting or pinning a specific agent version on the canvas: version is an
  Agents-area concern (S5) and both nodes always run the live version.
- Picking a Business Manager or WABA on the agent node: that is pinned once on the
  Audience node, workflow-scoped.
- An outbound number on the WhatsApp AI Chat Agent node: chat has no outbound dial.
- Managing BMs, WABAs, or provisioning numbers (that lives in channel onboarding,
  not the canvas node).
- Per-node overrides of the agent's prompt, tools, or settings: the node consumes
  the live published version as-is.
- Testing a draft from the canvas: drafts are tested in the Agents area (S2/S3),
  never run from a campaign.

## Acceptance criteria

AC1 - Given a Voice Call node with no agent selected, when I open its config, then
the voice-agent picker is required and the variable / tool-input mapping sections
are gated until an agent is chosen.

AC2 - Given a WhatsApp AI Chat Agent node with no agent selected, when I open its
config, then the chat-agent picker is required and the variable / tool-input mapping
sections are gated until an agent is chosen.

AC3 - Given I select an agent on either node, then no version selector appears and
the node is configured to run that agent's live version.

AC4 - Given the selected agent is later republished with a newer live version, when
a run launches, then it uses the new live version automatically, with no change to
the node.

AC5 - Given a selected agent, when I map its input variables and its tools' inputs,
then those mappings save and reload with the node.

AC6 - Given the Voice Call node, when I open the outbound-number picker, then I can
select one or more telephony numbers from the list, each selected number shows as a
removable chip with a running count, and no Business Manager or WABA step appears.

AC7 - Given the WhatsApp AI Chat Agent node, when I view its config, then there is
no outbound-number control at all.

AC8 - Given either agent node, when I look for a Business Manager / WABA picker,
then none appears; the WABA is pinned on the Audience node, workflow-wide.

AC9 - Given the Voice Call node, then it is invalid until an agent is set and at
least one outbound number is selected; given the WhatsApp AI Chat Agent node, then
it is invalid until an agent is set.

AC10 - Given a fully configured node, when I reopen it, then the agent, variable
mapping, and tool-input mapping (and, for the Voice Call node, the full set of
selected outbound numbers, call window, and retry) all reload with the saved values.

## Screenshots

Attach these in Jira:

- WhatsApp AI Chat Agent node: the agent picked, with the variable and tool-input
  mapping sections populated and no outbound-number or WABA control. Anchors R2, R4,
  R5, R6, R7.
- Voice Call node: the agent picked, variable and tool-input mapping, plus the
  multi-select outbound-number picker (telephony, not WABA) with several numbers
  selected as chips, and the call window / retry settings. Anchors R6, R8.
- Audience node Sender section (for reference): the BM -> WABA pin that is
  workflow-scoped, showing that the agent nodes do not re-pick it. Anchors R7, AC8.
```

---

