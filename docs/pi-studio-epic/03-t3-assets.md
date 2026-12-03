# PICOM-7682 - T3: Pi Studio: Assets section

### Summary

```
T3: Pi Studio: Assets section
```

### Description

````markdown
## User story

As a merchant, I want a shared media library to upload, generate, find and manage the images, videos and documents my templates use, so that creative is reusable, on-brand and not stale.

## Background and context

Before, media lived with individual messages or templates, with no shared library, no freshness control and no way to generate on-brand creative in place. Now, Assets is one library with search, type filters, a stats strip and a storage total; a merchant can upload real files or generate on-brand candidates, see AI and expiry badges, copy a link and delete, and the template editor picks media from this same library.

## Scope

In:
- The media library surface: stats, search, type filter, upload, generate, card metadata and badges, copy link, delete, and the editor media-picker integration.

Out:
- Asset rename (Phase 2).
- Real cloud storage and real AI image generation (Phase 2; prototype uses object URLs and a deterministic mock).

## Requirements

R-1: A stats strip shows All, Images, Videos, Documents and total Storage.
R-2: Search by name, tag or owner; filter by type (image, video, document); search and filter combine.
R-3: Upload accepts real files via drag-and-drop, reads image dimensions, captures tags and a valid-until date, and adds the asset with an upload recorded.
R-4: Generate produces on-brand candidate images from a prompt and a chosen format, reading the Brand kit for on-brand styling; the chosen candidate is added as an AI-generated asset with its prompt recorded.
R-5: Each card shows a thumbnail or kind icon, a kind badge, an AI badge when generated, an expired badge past the valid-until date, and metadata (size, dimensions, duration, tags, owner, valid-until).
R-6: Card actions: Copy link and Delete; deletion is recorded.
R-7: The editor media picker reads from this library, is restricted to the kind the slot accepts, and warns when a chosen asset is stale.
R-8: Empty states distinguish "no assets yet" from "no assets match your filters".

## Acceptance criteria

AC-1 (verifies R-1, R-2): Filter and stats
Given I am on the Assets tab
When I filter by type Image
Then only image assets are shown
And the stats strip still shows the totals across all types

AC-2 (verifies R-3): Upload
Given I open the Upload dialog
When I drop an image, add tags and a valid-until date, and confirm
Then the asset appears in the library with its dimensions and metadata
And an upload entry is recorded

AC-3 (verifies R-4): On-brand generate
Given I open the Generate dialog
When I enter a prompt, choose a format with on-brand enabled, and pick a candidate
Then the candidate is added as an AI-generated asset carrying its prompt
And it shows an AI badge

AC-4 (verifies R-5): Expiry badge
Given an asset's valid-until date is in the past
When I view the library
Then that asset shows an expired badge

AC-5 (verifies R-6): Copy link and delete
Given an asset card
When I choose Copy link
Then the asset link is on my clipboard
And choosing Delete removes the asset and records the deletion

AC-6 (verifies R-7): Picker warns on a stale asset
Given I am attaching media in the template editor
When I pick an asset past its valid-until date
Then I see a stale-asset warning
And the picker only offers assets of the kind the slot accepts

AC-7 (verifies R-8, negative): Empty states
Given the library has assets
When my search and filter match nothing
Then I see "no assets match your filters"
And when the library has no assets at all I see "no assets yet"

Rules:
- Uploaded and generated assets are shared across the workspace and reused by the editor.
- Deletion is recorded; expired assets remain visible but clearly flagged.

## Dependencies and assumptions

- Pi Studio workspace shell (foundational scope).
- Consumed by T2 (editor media picker); fed by T4 (Brand kit).

## Design and references

- [Attach: Assets library with stat strip, AI and expiry badges]
- [Attach: Generate dialog]
````
