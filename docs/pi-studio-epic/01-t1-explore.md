# PICOM-7680 - T1: Pi Studio: Explore section

### Summary

```
T1: Pi Studio: Explore section
```

### Description

````markdown
## User story

As a merchant, I want an Explore gallery of ready-to-use workflows, templates and agents that I can preview and drop into the right builder, so that I can start from a proven pattern instead of a blank canvas.

## Background and context

Before, there was no catalog of proven starting points; every campaign, template or agent began from a blank canvas, with no way to preview a pattern first. Now, Explore is the first section of Pi Studio: a searchable, filterable gallery whose cards preview in a channel-accurate view and whose primary action hands the item to the correct builder. It shortens time to first campaign and keeps new merchants on paved paths.

## Scope

In:
- The Explore gallery as a tab of Pi Studio: cards, type and collection filters, search, per-type preview, and the handoffs into the campaign builder, agent builder and template editor.

Out:
- Authoring or editing the catalog content itself (the catalog is curated and seeded, managed outside this story).
- Any SMS starting point (no in-product SMS builder).
- The internals of the builders Explore hands off to, beyond the entry point.

## Requirements

R-1: Explore is the default tab of Pi Studio and lists starting points as cards. Each card shows a type badge, title, description, tags, its collection label(s) and a Preview action.
R-2: Type filter with live counts: All, Workflow, WhatsApp, RCS, Agent. SMS is intentionally excluded.
R-3: Collection filter: BFSI, Retail and E-commerce, Customer Support, Marketing and Growth, Re-engagement, Authentication.
R-4: Search matches title, description, tags and template body; search and filters combine.
R-5: Preview is channel-accurate per type: WhatsApp and RCS render a phone preview; an agent shows tools, input variables, master prompt and post-call captures; a workflow shows a node-by-node timeline with node and edge counts.
R-6: The card primary action reads "Add workflow" for a workflow and "Use this" for every other type.
R-7: Workflow handoff: the action clones the selected example into a new campaign in Draft status and opens it in the campaign builder.
R-8: Agent handoff: the action opens the agent builder pre-filled with the agent type and template.
R-9: Template handoff: the action opens the Channel Templates editor in clone mode for that channel.
R-10: The Explore tab badge shows the number of starting points; the footer shows "Showing X of N ready-to-use starting points"; an empty result shows a clear empty state.
R-11 (non-functional): Filter and search results update within 100 ms of input on a mid-tier laptop, with no visible layout shift as the grid re-renders.

## Acceptance criteria

AC-1 (verifies R-1, R-10): Browsing the gallery
Given I open Pi Studio
When the workspace loads
Then the Explore tab is selected by default
And I see starting-point cards, each with a type badge, title, description, tags and a Preview action
And the footer shows "Showing N of N ready-to-use starting points"

AC-2 (verifies R-2, R-4): Filter and search combine
Given I am on the Explore tab
When I select the type "Workflow" and type a term in search
Then only workflow cards whose title, description, tags or template body match the term remain
And the type counts reflect the full catalog, not the filtered subset

AC-3 (verifies R-2): SMS is not offered
Given I am viewing the type filters
Then there is no SMS type option

AC-4 (verifies R-5): Channel-accurate preview
Given I click Preview on a WhatsApp template card
Then I see a WhatsApp phone preview of that template
And closing the preview returns me to the gallery with my filters intact

AC-5 (verifies R-6, R-7): Add workflow creates a draft campaign
Given I am viewing a workflow card
When I click "Add workflow"
Then a new campaign is created in Draft status from that example
And I land in the campaign builder for the new campaign showing the example's nodes and edges

AC-6 (verifies R-8): Use this on an agent
Given I am viewing an agent card
When I click "Use this"
Then the agent builder opens pre-filled with that agent's type and template

AC-7 (verifies R-9): Use this on a template
Given I am viewing a template card
When I click "Use this"
Then the Channel Templates editor opens in clone mode for that template's channel

AC-8 (verifies R-10, negative): Empty result
Given I am on the Explore tab
When my filter and search combination matches nothing
Then I see a clear empty state and no cards
And the footer shows "Showing 0 of N ready-to-use starting points"

Rules:
- The catalog is read-only in Explore; cards cannot be edited or deleted here.
- A handoff never mutates the source example; it always produces a new campaign, agent draft or template.

## Dependencies and assumptions

- Pi Studio workspace shell (foundational scope in this epic).
- The campaign builder, agent builder and Channel Templates editor (T2) exist as handoff targets.
- Assumes the curated catalog content is seeded and maintained outside this story.

## Design and references

- [Attach: Explore gallery with type pills and collection chips]
- [Attach: a workflow Preview timeline]
````
