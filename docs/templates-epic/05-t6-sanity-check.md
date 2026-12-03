# NEW (child of the Templates epic) - T6: Sanity check: template and media parity across surfaces

### Summary

```
T6: Sanity check: template and media parity across Journeys, Broadcasts, WhatsApp Flows and Inbox
```

### Description

````markdown
## User story

As a merchant, I want every place that sends a template or media to use the same templates, the same media library and the same channel rules as Templates and Journeys, so that what I build once works the same everywhere and nothing I upload gets lost.

## Background and context

Before, a codebase sweep found the surfaces had drifted:
- WhatsApp templates created in Templates never reached Broadcasts or the Journeys WhatsApp node: both read the static seed, and a second static resolver fed node handles and analytics.
- Broadcasts read static RCS and SMS seeds too, so an RCS template auto-approved on JIO showed in Journeys but not in Broadcasts.
- The asset library was used nowhere outside Templates: the Journeys media step was a URL box, WhatsApp Flows media was a URL box, Broadcasts had no media input even for image-header templates, and nothing wrote to the library.
- Node empty states pointed to "Channels -> SMS / RCS -> Templates", which no longer exists.
- Inbox has no composer (read-only) and renders WhatsApp templates with its own copied preview; RCS and SMS show as plain bubbles.

Now, Journeys and the Template section are the reference behaviour and every other surface matches them. This is a parity and sanity story, not a new feature.

## Scope

In:
- Journeys: WhatsApp, RCS and SMS nodes read live template stores; WhatsApp media step gains the library.
- Broadcasts: live stores for all channels; header media for WhatsApp media-header templates.
- WhatsApp Flows: media from the library.
- Inbox: preview parity audit (read-only).
- Analytics: template names, buttons and segments resolve from the live stores.
- Re-pointing every stale "Channels -> Templates" pointer.

Out:
- An Inbox composer to send templates (later; not in v2).
- Get cURL outside Templates; API payload alignment between docs and Get cURL (later).
- Carousel anywhere.

## Requirements

Templates parity:
R-1: The Journeys WhatsApp node, Broadcasts and Analytics resolve WhatsApp templates from the live shared store (WABA-scoped, Approved only for sending), so a template created, approved, edited or deleted in Templates is reflected everywhere immediately.
R-2: Broadcasts reads the live RCS and SMS stores (RCS Approved only; SMS all, since DLT templates are always active), matching the Journeys RCS and SMS nodes.
R-3: Approved-only filtering and WABA scoping are the same in Journeys and Broadcasts.

Media parity:
R-4: The Journeys WhatsApp node media step keeps its per-lead URL variable and constant modes and adds: "Use template's media" (the header media saved on the template) and "Choose from Assets" (the library picker with the WhatsApp header slot rules: incompatible and expired assets blocked).
R-5: In variable mode the hint states the rule for per-lead URLs: public HTTPS on the merchant's own domain, ending in an allowed extension; leads with an empty value get the template's header media.
R-6: Broadcasts shows a required "Header media" field for WhatsApp templates with an image, video or document header, defaulting to the template's media, using the shared media field; a `media_url` CSV column overrides it per recipient. Send is disabled while it is missing.
R-7: WhatsApp Flows media (image, video, document) keeps the URL input and adds "Choose from Assets" with the same slot rules; the node preview renders the picked asset.
R-8: Any media uploaded or generated from Journeys, Broadcasts or WhatsApp Flows is saved to Assets with its origin ("via Journeys", "via Broadcasts", "via WhatsApp Flows").

Pointers and preview:
R-9: SMS and RCS node empty states say "Add one in Templates -> Channel Templates -> SMS / RCS"; API docs and module docs point to Templates -> Channel Templates. No text in the app points to "Channels -> ... -> Templates".
R-10: Inbox is read-only in this phase (no composer to send a template), so it has no template or media input to align; its preview gaps are recorded in the Phasing note.

## Acceptance criteria

AC-1 (verifies R-1): New WhatsApp template reaches Journeys
Given I create and approve a WhatsApp template in Templates on the selected WABA
When I open a Journeys WhatsApp node's template picker
Then the template is listed and selectable, with its buttons as node outputs

AC-2 (verifies R-1, R-2): New templates reach Broadcasts
Given an approved WhatsApp template and a JIO RCS template created in Templates
When I create a broadcast on each channel
Then both templates are offered

AC-3 (verifies R-4): Library in the Journeys media step
Given a WhatsApp node using an image-header template
When I click Choose from Assets
Then only images that fit the WhatsApp image header are pickable and the URL is set to the asset's public link

AC-4 (verifies R-6, negative): Broadcast needs header media
Given a WhatsApp template with an image header and no saved media
Then Header media is required and Send is disabled until media is added

AC-5 (verifies R-7, R-8): WhatsApp Flows media lands in Assets
Given I upload an image through Choose from Assets in a WhatsApp Flows image node
Then the node shows the image
And it appears in Templates -> Assets with "via WhatsApp Flows"

AC-6 (verifies R-10): Inbox unchanged
Given I open a conversation in Inbox
Then it renders as before, with no template or media input

AC-7 (verifies R-9): No stale pointers
Given an RCS node with no approved templates for the agent
Then the empty state says to add one in Templates -> Channel Templates -> RCS

Rules:
- One source of truth per channel template store; no surface reads a static seed for sending.
- One media rule set (media-specs) for every surface.
- Media added anywhere is in Assets.

## Dependencies and assumptions

- T2 (media field, template header media), T3 (library), T5 (templates live only in Templates).
- Inbox stays read-only in this phase.

## Design and references

- [Attach: Journeys WhatsApp node media step with Choose from Assets]
- [Attach: Broadcast dialog with Header media]
- [Attach: WhatsApp Flows image node with library pick]

## Phasing note

Phase 1 (this story): Journeys, Broadcasts, WhatsApp Flows and Analytics parity, library everywhere, pointers re-pointed.
Later: Inbox. It renders WhatsApp templates with its own preview, copied in two files (`Conversations.tsx`, `inbox.$id.tsx`), with hard-coded media and no link to a template id; RCS rich cards and SMS show as plain bubbles. Unify both into the shared channel previews, render header media from the template's public URL, and add a composer that uses the same template picker and media field.

## Migration map

| Surface | Before | After | Notes |
|---|---|---|---|
| Journeys WhatsApp node templates | Static seed (`templatesForWaba`), static resolver | Live store, WABA-scoped, Approved | Resolver shared with analytics |
| Journeys RCS / SMS nodes | Live stores | Live stores | Unchanged; empty-state text re-pointed |
| Journeys WhatsApp media step | URL variable or constant only | Plus "Use template's media" and Assets picker | Same slot rules as the builder |
| Broadcasts templates | Static seeds for all channels | Live stores | Approved-only, WABA-scoped |
| Broadcasts header media | None | Required field, defaults to template media | `media_url` column overrides |
| WhatsApp Flows media | URL text box | URL plus Assets picker | Picked media previews on the node |
| Uploads outside Templates | Not saved anywhere | Saved to Assets with origin | Single library |
| Analytics template lookups | Static seed for WhatsApp | Live store | Names and buttons resolve for new templates |
| Inbox | Own copied WhatsApp preview; RCS / SMS plain | Unchanged in Phase 1 | Shared preview and composer: later (Phasing note) |
| Node empty states and docs | "Channels -> ... -> Templates" | "Templates -> Channel Templates -> <channel>" | Re-pointed |
````
