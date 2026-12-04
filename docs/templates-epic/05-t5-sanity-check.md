# PICOM-7684 (repurpose: replace Summary and Description) - T5: Sanity check: template and media parity across surfaces

> Jira action: repurpose PICOM-7684. Replace its Summary and Description with the ones below; it now carries the parity story.

### Summary

```
T5: Templates: sanity check for template and media parity across Journeys, Broadcasts, WhatsApp Flows and Inbox
```

### Description

````markdown
## User story

As a merchant, I want every place that sends or shows a template or media to use the same templates, the same media library and the same channel rules as Templates and Journeys, so that what I build once works the same everywhere and nothing I upload gets lost.

## Background and context

This epic adds AI Assist, a shared media library (Assets), header media saved on templates and one set of channel media rules to Templates. Templates are also used in Journeys (WhatsApp, RCS and SMS nodes), Broadcasts, WhatsApp Flows and Inbox. Unless those surfaces follow the same rules, a merchant would see different template lists, attach media that a channel rejects, or upload media that never reaches the library.

Today, outside Templates:
- The Journeys WhatsApp node takes header media as a URL (a variable or a constant); there is no library and no check against channel limits.
- WhatsApp Flows media nodes take a URL in a text box.
- Broadcasts has no header media input, even for templates with an image, video or document header.
- Inbox renders WhatsApp template messages with its own preview; RCS rich cards and SMS show as plain bubbles.
- The SMS and RCS node empty states tell merchants to add templates under "Channels -> SMS / RCS -> Templates", which does not exist.

Journeys and Templates are the reference behaviour. This story checks and aligns every other surface to them.

## Scope

In:
- Journeys: template lists and the WhatsApp media step.
- Broadcasts: template lists and header media.
- WhatsApp Flows: media nodes.
- Inbox: rendering of template messages in a conversation.
- Analytics: template lookups for names, buttons and segments.
- Every pointer that sends merchants to a template location.

Out:
- An Inbox composer for sending templates (Inbox stays read-only).
- WhatsApp Carousel anywhere.
- The Templates sections themselves (T1 to T4).

## Requirements

Templates:
R-1: The template pickers in the Journeys WhatsApp, RCS and SMS nodes and in Broadcasts read the same template source as Channel Templates, with the same rules: WhatsApp scoped to the selected WABA and Approved only; RCS Approved only; SMS all registered templates (DLT templates are always active). A template created, approved, edited or deleted in Templates is reflected in every picker immediately.
R-2: Analytics resolves template names, button branches and SMS segments from the same source, so new templates report correctly.

Media:
R-3: The Journeys WhatsApp node media step keeps its per-lead URL variable and constant modes and adds "Use template's media" (the header media saved on the template) and "Choose from Assets" (the same library picker as the builders; anything that breaks the WhatsApp header rules is flagged once added). Uploads and generations from there are saved to Assets.
R-4: Per-lead media URLs must be public HTTPS links (no login, not an expiring signed link) ending in an extension the header accepts; leads with an empty value receive the template's header media. At journey launch, a pre-flight check fetches constant media URLs and flags type or size problems.
R-5: Broadcasts shows a required "Header media" field for WhatsApp templates with an image, video or document header, using the same media field as the builders and defaulting to the template's media; a `media_url` column in the audience file overrides it per recipient. Send is disabled while it is missing.
R-6: WhatsApp Flows media nodes (image, video, document) keep the URL input and add "Choose from Assets" with the same rules; the node preview shows the picked media.
R-7: Any media uploaded or generated from Journeys, Broadcasts or WhatsApp Flows is saved to Assets with its origin shown on the card ("via Journeys", "via Broadcasts", "via WhatsApp Flows").

Inbox:
R-8: Template messages in a conversation render with the same channel previews as Templates: WhatsApp with its header media (from the template's public URL), body with values and buttons; RCS as a rich card (media from the asset's public URL, title, description, suggestions); SMS as text with the sender ID it went out under ("From PICOMM").

Pointers:
R-9: The SMS and RCS node empty states say "Add one in Templates -> Channel Templates -> SMS / RCS"; API docs and help text point to Templates -> Channel Templates. No text in the product points to "Channels -> ... -> Templates".

## Acceptance criteria

AC-1 (verifies R-1): New WhatsApp template reaches Journeys
Given I create and get a WhatsApp template approved in Templates on the selected WABA
When I open a Journeys WhatsApp node's template picker
Then the template is listed and selectable, with its buttons as node outputs

AC-2 (verifies R-1): New templates reach Broadcasts
Given an approved WhatsApp template and an approved RCS template created in Templates
When I create a broadcast on each channel
Then both templates are offered

AC-3 (verifies R-1, negative): Unapproved templates stay out
Given a WhatsApp template that is Pending or Rejected
Then it is not offered in Journeys or Broadcasts

AC-4 (verifies R-3): Library in the Journeys media step
Given a WhatsApp node using an image-header template
When I click Choose from Assets
Then I can pick any active image from Assets
And the media URL is set to the asset's public link, with the same checks as the builder

AC-5 (verifies R-5, negative): Broadcast needs header media
Given a WhatsApp template with an image header and no saved media
Then Header media is required and Send is disabled until media is added

AC-6 (verifies R-6, R-7): WhatsApp Flows media lands in Assets
Given I upload an image through Choose from Assets in a WhatsApp Flows image node
Then the node shows the image
And it appears in Templates -> Assets with "via WhatsApp Flows"

AC-7 (verifies R-8): Inbox renders templates like Templates
Given a conversation containing a WhatsApp image-header template and an RCS rich card
Then the WhatsApp message shows its header image and buttons
And the RCS message shows as a rich card with its media, title, description and suggestions
And an SMS shows "From <sender ID>" above its text

AC-8 (verifies R-9): No stale pointers
Given an RCS node with no approved templates for the agent
Then the empty state says to add one in Templates -> Channel Templates -> RCS

Rules:
- One template source per channel; every surface reads it.
- One set of channel media rules for every surface.
- Media added anywhere is in Assets.

## Dependencies and assumptions

- T1 (media field, header media saved on templates, channel media rules), T2 (library and public URLs).
- Inbox remains read-only; a composer is a separate, later story.

## Design and references

- [Attach: Journeys WhatsApp node media step with Choose from Assets]
- [Attach: Broadcast dialog with Header media]
- [Attach: WhatsApp Flows image node with a library pick]
- [Attach: Inbox thread with a WhatsApp media template]
- [Attach: Inbox thread with an RCS rich card]

## Migration map

| Surface | Today | After this story | Notes |
|---|---|---|---|
| Journeys WhatsApp / RCS / SMS template pickers | Template lists per node | Same source and rules as Channel Templates | WhatsApp: WABA-scoped, Approved only |
| Journeys WhatsApp media step | URL variable or constant only | Plus "Use template's media" and Choose from Assets | Same slot rules as the builders; launch pre-flight |
| Broadcasts template picker | Template list per channel | Same source and rules as Channel Templates | Approved only |
| Broadcasts header media | No input | Required field, defaults to the template's media | `media_url` column overrides |
| WhatsApp Flows media | URL text box | URL plus Choose from Assets | Picked media previews on the node |
| Media uploaded outside Templates | Not kept anywhere | Saved to Assets with its origin | One library |
| Analytics template lookups | Per-report lookups | Same template source | New templates report correctly |
| Inbox template messages | Own WhatsApp preview; RCS / SMS as plain bubbles | Same channel previews as Templates; SMS shows its sender ID | Read-only; no composer |
| Node empty states and docs | "Channels -> ... -> Templates" | "Templates -> Channel Templates -> <channel>" | Re-pointed |
````
