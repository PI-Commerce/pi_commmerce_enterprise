# PICOM-7681 - T2: Pi Studio: Channel Templates section

### Summary

```
T2: Pi Studio: Channel Templates section
```

### Description

````markdown
## User story

As a merchant, I want one section to create, import, govern, preview and send every WhatsApp, RCS and SMS template, so that all my channel templates are managed cohesively in one place with the right rules for each channel.

## Background and context

Before, templates were managed inside each Channel's own page, next to that channel's onboarding and connection setup, with inconsistent columns and no shared cross-channel view, and the same registry was reachable from more than one place. Now, Channel Templates is the single home for the template registry and authoring: one channel at a time, channel-native columns, and the full lifecycle (create or import, AI-assisted authoring, validation, channel-correct approval and governance, a read-only preview with history, and one-click Send API via Get cURL). Removing templates from the Channels pages is handled in T5.

## Scope

In:
- The cross-channel registry (list, stats, switch, filter, search, paginate), the full-screen authoring and import editor for WhatsApp, RCS and SMS, the governance and lifecycle model, the read-only preview with per-template history, and Get cURL.

Out:
- Removing the templates surface from Channels and redirecting its entry points (T5).
- The shared template data stores themselves (reused as-is).
- Real approval integrations with Meta, providers and DLT, and production AI and media backends (Phase 2).

## Requirements

Registry and listing:
R-1: A stats strip shows six counts: All, WhatsApp, RCS, SMS, Approved, Pending.
R-2: A channel switcher selects exactly one channel at a time (WhatsApp, SMS, RCS). There is no "All" view, and the selected channel sets the create target.
R-3: Columns are channel-native:
- WhatsApp: ID, Name (with language), WABA ID, Create date, Category, Status.
- RCS: Name (with body), Agent, Agent ID, Type, Template, Template ID, Approval, Create date.
- SMS: Template ID, Name (with body), Category, Sender ID, Create date, Segments.
R-4: Search matches name, body, id and category; a status filter offers Approved, Active, Pending, Rejected, Draft; filters combine with the channel switcher.
R-5: Pagination at a fixed page size with Prev/Next, a "Showing X to Y of N" count and a page indicator; the page resets when a filter changes.
R-6: Empty states distinguish "no templates yet" from "no templates match your filters".

Create and import (editor):
R-7: The primary button reads "New {channel} template" for WhatsApp and RCS and "Import SMS template" for SMS, and opens the editor for the selected channel.
R-8: The editor is full-screen and channel-aware, with a scrollable form, a sticky phone preview and a pinned footer; an outside click does not discard progress; save and submit are disabled while any validation error is present, and the first error is surfaced.
R-9: WhatsApp authoring supports WABA, name (lowercase and underscore rule), category, language, format (Text, Image, Video, Document, Carousel), header text or media, body with a character counter, footer, and buttons (Quick reply, URL, Phone number, Link flow); Carousel supports 2 to 10 cards with a uniform media kind, per-card body and up to two buttons.
R-10: RCS authoring supports a brand to provider to agent cascade, Text or Rich card, title, body with named variables, suggestions (Reply, URL, Dialer), and provider-driven media (type, orientation, height, alignment) clamped to the provider's accepted shapes.
R-11: SMS import supports name, DLT Template ID (locked on edit), SMS type, category, principal entity and sender cascade, and DLT-approved content with a live segment, encoding and character count.
R-12: AI Assist drafts copy from a prompt and a tone (Friendly, Professional, Urgent, Playful) and refines it (Shorten, Expand, Friendlier, More formal, Add emoji); the merchant can accept the result into the body.
R-13: Media is chosen via the Assets picker (T3), restricted to the kind the slot accepts.

Governance and lifecycle:
R-14: Allowed actions are decided by channel and status: WhatsApp and RCS are authored, SMS is imported (view-only authoring); a Pending template is locked to read-only with "Duplicate to edit" as the only change path; a Draft is freely editable; editing an Approved, Rejected or Active template resubmits it for approval.
R-15: Approval matches the channel regime: WhatsApp via Meta, RCS via provider (JIO instant, Netcore-VI asynchronous Pending), SMS DLT-verified and shown as Active.
R-16: The row action menu is capability-driven: Open, Edit (or Duplicate to edit when locked), Clone, Get cURL, Delete; deleting asks for confirmation and records the deletion.

Preview and history:
R-17: Opening a template shows a read-only preview: name, channel badge, status badge, an approval-impact banner, per-channel metadata, created and last-updated (actor plus relative time), the raw body and a channel phone preview.
R-18: A per-template history timeline lists every change, with an empty state when there are none; every create, edit, clone, delete and upload appends exactly one entry with an actor and a timestamp.

Send API (Get cURL):
R-19: Get cURL is available from the row menu and the preview; it shows the Send API endpoint and a channel-correct cURL built from the template.
R-20: The merchant must pick a sender (WhatsApp from/number, SMS sender id, RCS agent) before copying; the API key can be revealed and copied; the command reflects the selected template and sender.

Non-functional:
R-21: Switching channel or applying a filter updates the table within 100 ms on a mid-tier laptop for a registry of up to a few hundred templates.

## Acceptance criteria

AC-1 (verifies R-2, R-3): Channel switch shows channel-native columns
Given I am on Channel Templates with WhatsApp selected
When I switch to RCS
Then the table shows the RCS columns (Name, Agent, Agent ID, Type, Template, Template ID, Approval, Create date)
And the create button now targets RCS

AC-2 (verifies R-2): No All view
Given I am on Channel Templates
Then exactly one channel is always selected and there is no "All" option

AC-3 (verifies R-4, R-5): Filter resets pagination
Given I am on page 3 of WhatsApp templates
When I change the status filter to Approved
Then the list shows page 1 of the filtered results
And the count reads "Showing 1 to N of M"

AC-4 (verifies R-7, R-8): Create targets the selected channel
Given SMS is the selected channel
When I click the primary create button
Then it reads "Import SMS template"
And the SMS import editor opens full-screen with a pinned footer and a sticky preview

AC-5 (verifies R-8, R-9, negative): Validation blocks save
Given I am creating a WhatsApp template
When the name contains an uppercase letter or the body is empty
Then the save and submit actions are disabled
And the first validation error is shown

AC-6 (verifies R-9): WhatsApp carousel limits
Given I am authoring a WhatsApp Carousel template
When I add cards
Then I can have between 2 and 10 cards of a uniform media kind, each with a body and up to two buttons

AC-7 (verifies R-11): SMS Template ID is locked on edit
Given I open an existing SMS template to edit
Then the DLT Template ID field is read-only

AC-8 (verifies R-12): AI Assist drafts into the body
Given I am in the editor with the AI Assist panel
When I enter a prompt, pick a tone, generate, and accept the result
Then the generated copy replaces the body and respects the channel's character limits

AC-9 (verifies R-14): Pending template is locked
Given a template is Pending review
When I open its action menu
Then Edit is replaced by "Duplicate to edit"
And I cannot change the template in place

AC-10 (verifies R-14): Editing an approved template resubmits
Given a template is Approved
When I edit and save it
Then it is submitted for approval and its status reflects the resubmission

AC-11 (verifies R-15): Provider-driven approval state
Given I submit an RCS template for a JIO agent
Then it is Approved immediately
And for a Netcore-VI agent it is Pending until the provider responds

AC-12 (verifies R-16, negative): Delete asks for confirmation
Given I choose Delete on a template
When the confirmation dialog appears and I cancel
Then the template is not removed
And choosing Delete and confirming removes it and records the deletion

AC-13 (verifies R-17, R-18): Preview and history
Given I open a template
Then I see a read-only preview with status, metadata, created and last-updated, and a phone preview
And a history timeline listing its changes, or an empty state if there are none

AC-14 (verifies R-19, R-20): Get cURL requires a sender
Given I open Get cURL for a template
Then I see the Send API endpoint and a channel-correct cURL
And copy is disabled until I pick a sender
And once a sender is chosen the command reflects that template and sender and the API key can be revealed and copied

Rules:
- A merchant always views exactly one channel at a time in the registry.
- SMS templates are import-only; they are never authored from scratch in-product.
- A template in Pending review is immutable in place; the only change path is Duplicate to edit.
- Every create, edit, clone, delete and import writes exactly one history entry.
- Get cURL copy is blocked until a sender is selected.

## Dependencies and assumptions

- Pi Studio workspace shell (foundational scope).
- T3 (Assets) provides the media picker.
- T5 re-homes templates out of Channels; this story delivers the destination surface T5 points to.
- Reuses the existing shared template stores; no data migration needed.

## Design and references

- [Attach: Channel Templates table on WhatsApp with stats strip and switcher]
- [Attach: full-screen editor with AI Assist]
- [Attach: Get cURL dialog]
````
