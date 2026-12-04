# PICOM-7680 (edit: replace Summary and Description) - T4: Explore section

> Jira action: edit PICOM-7680 (Summary and Description) and attach every file under `flows/` (start with `flows/README.md`).

### Summary

```
T4: Templates: Explore section
```

### Description

````markdown
## User story

As a merchant, I want an Explore gallery of ready-to-use workflows, templates and agents that I can preview and drop into the right builder, so that I can start from a proven pattern instead of a blank canvas.

## Background and context

Today every campaign, template and agent starts from a blank canvas, and there is no way to preview a proven pattern first. Explore is a new, fourth section of Templates (after Channel Templates, Assets and Brand kit): a searchable gallery whose cards preview in a channel-accurate view and whose primary action hands the item to the right builder. A template handoff opens that channel's existing builder in Channel Templates, pre-filled as a copy.

The catalog is common to every merchant: it is curated by Product and shipped with the platform, not tenant data. So that it is built exactly as designed, every item has a flow and structure document attached to this story.

## Scope

In:
- The Explore gallery as the fourth section of Templates: cards, type and collection filters, search, per-type preview, and the handoffs into the Journeys builder, the Agents builder and the Channel Templates builders.
- The flow and structure document for every catalog item (`flows/`).

Out:
- Authoring or editing catalog content in product (curated outside this story).
- Any SMS starting point: SMS content must be registered on DLT before it is added, so a ready-made SMS template cannot be used as-is (drafting help for SMS is AI Assist, T1.3).
- The internals of the builders Explore hands off to.

## Requirements

R-1: Explore is the fourth tab of Templates and lists starting points as cards: type badge, title, description, tags, collection labels and a Preview action.
R-2: Type filter with live counts: All, Workflows, WhatsApp, RCS, Agents. SMS is intentionally excluded.
R-3: Collection filter: BFSI, Retail & E-commerce, Customer Support, Marketing & Growth, Re-engagement, Authentication.
R-4: Search matches title, description, tags and template body; search and filters combine.
R-5: Preview is channel-accurate per type: WhatsApp and RCS show a message preview; an agent shows tools, input variables, prompt and post-call captures; a workflow shows the full graph with node and connection counts.
R-6: The primary action reads "Add workflow" for a workflow and "Use this" for every other type.
R-7: Workflow handoff: clones the example into a new journey in Draft status, confirms "Workflow added to Journeys" and opens it in the Journeys builder.
R-8: Agent handoff: opens the agent builder pre-filled with the agent type and template.
R-9: Template handoff: switches to Channel Templates on that channel and opens that channel's builder as a copy: title "Create Template" / "Add RCS Template", name `<name>_copy`, WhatsApp as Draft on the selected WABA with variable samples pre-filled, RCS as Pending on save.
R-10: The Explore tab badge shows the number of starting points; the footer shows "Showing X of N ready-to-use starting points". An empty result shows "Nothing here yet. Try a different type, collection or search." and the footer reads "No matches".
R-11: Flow documents: one per catalog item (12 workflows, 6 WhatsApp, 4 RCS, 4 agents) with an index. Workflows: purpose, a flowchart, every node in flow order with its configuration (audience columns, template and variable mapping, conditions, delays, agent and calling window, A/B variants), every edge with its branch, and the channel templates used. Templates: full structure, variables, media slot and spec. Agents: tools, input variables, settings and master prompt. Maintained by Product alongside the catalog.
R-12 (non-functional): Filter and search update within 100 ms with no layout shift.

## Acceptance criteria

AC-1 (verifies R-1, R-10): Fourth section
Given I open Templates
Then the tabs read Channel Templates, Assets, Brand kit, Explore in that order
And Explore shows "Showing N of N ready-to-use starting points"

AC-2 (verifies R-2, R-4): Filter and search combine
Given I select Workflows and search a term
Then only workflows matching the term remain and type counts reflect the full catalog

AC-3 (verifies R-2): SMS is not offered
Then there is no SMS type option

AC-4 (verifies R-7): Add workflow
Given a workflow card
When I click Add workflow
Then a Draft journey is created and opens in the Journeys builder with the example's nodes and connections

AC-5 (verifies R-9): Use this on a WhatsApp template
Given a WhatsApp starting point
When I click Use this
Then Channel Templates opens on WhatsApp with the builder titled Create Template
And the name is `<name>_copy` and every body variable has a sample value

AC-6 (verifies R-8): Use this on an agent
Then the agent builder opens pre-filled with that agent's type and template

AC-7 (verifies R-11): Flow docs match the catalog
Given the flow docs index
Then it lists 26 items, and each workflow doc's node and connection counts equal the graph shown in Preview

AC-8 (verifies R-10, negative): Empty result
Given a filter and search that match nothing
Then I see "Nothing here yet. Try a different type, collection or search."
And the footer reads "No matches"

Rules:
- The catalog is read-only in Explore.
- A handoff never mutates the source item; it always produces a new journey, agent draft or template copy.
- Whenever the catalog changes, its flow docs are updated in the same change.

## Dependencies and assumptions

- Templates shell (epic); T1 (Channel Templates builders as the template handoff target); the Journeys and Agents builders.
- The catalog content is curated and maintained by Product outside this story.

## Design and references

- [Attach: Explore as the fourth tab]
- [Attach: a workflow Preview graph]
- Attachments: flows/README.md and every file under flows/
````
