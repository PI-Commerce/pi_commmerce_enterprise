# PICOM-7682 (edit: replace Summary and Description) - T2: Assets section

### Summary

```
T2: Templates: Assets section
```

### Description

````markdown
## User story

As a merchant, I want one media library where every image, video and document has a public link, a validity date and a clear view of which channels it works on, with tags I can pick from, storage I can see, and AI images generated straight into it at each channel's size, so that creative is reusable everywhere, never stale and never rejected by a channel.

## Background and context

Today there is no shared media library. Media is uploaded inside each template and cannot be reused; it has no public link of its own, no validity date, no tags and no view of which channels it works on. Media used in Journeys, Broadcasts or WhatsApp Flows is entered as a URL and kept nowhere.

Assets is a new section of Templates: the single library behind every media slot in the product. Industry research shaped the policy:
- No engagement platform publishes a standard expiry for library media; the retention figure that recurs is 12 to 13 months (Airship library, Kameleoon, Twilio message media). Default 12 months, max 24.
- Braze and Iterable keep a deleted asset's URL serving so live messages do not break. We keep a 30-day grace.
- Storage: Braze and HubSpot publish no total storage limit. 10 GB per tenant holds about 10,000 to 30,000 optimised message images (0.3 to 1 MB each) and works as an abuse guard. Warn at 80% and 95%, block uploads and generations at 100%, never block sends.
- Tags: free-form with autocomplete from existing tags is the common pattern.
- Generation: tools that size images to a channel ask for the channel format first (CleverTap, Adobe Journey Optimizer). Braze and Canva return 4 variations per request, and Braze and Klaviyo save only the variants the user picks. CleverTap and MoEngage cap generation at 100 images a month.

> Why: one library with channel-aware rules is what makes media reusable across WhatsApp and RCS without rejections, and generating straight into it at the channel's size means AI creative is ready to use, not a file to resize.

## Scope

In:
- Library surface: stats, search and filters, grid cards, actions.
- Storage and CDN hosting with a public URL per asset; validity policy and extend; storage quota; tag dropdown; channel compatibility; upload caps; origin surface; delete with confirmation.
- AI image generation: the Generate images dialog on Assets, and the same panel behind "Generate with AI" in every builder media field.

Out:
- Media upload / get APIs returning a media id (Phase 2).
- Folders and asset rename (later).
- Brand kit contents, how On-brand builds the prompt, logo compositing, post-generation checks and the image model (T3); builder media field (T1).
- Generating video or documents (images only).

## Requirements

Library and cards:
R-1: Stats strip: All assets, Images, Videos, Documents (active assets) and Storage (used of quota with a bar).
R-2: Filters that combine: search (name, tag, owner), Type, Tag (existing tags with counts), Owner and Fits (Any, WhatsApp, RCS). Clear filters is one click; empty states distinguish "no assets yet" from "no assets match your filters".
R-3: Each card shows a real thumbnail (or kind icon), kind badge, AI badge when generated, an "Expires in N days" badge inside 14 days, size, dimensions, duration, channel fit chips (WhatsApp, RCS) with the reason on hover when it does not fit, tags (click to filter), the public URL (click to copy), valid-until, owner, created date and, when added outside Assets, "via <surface>".
R-4: Card actions: Copy public link, Extend to 12 months, Delete. Delete asks for confirmation and explains the link keeps serving for 30 days.

Public URL:
R-5: Every asset gets a permanent, unguessable public HTTPS URL on our own domain, keyed by asset id (for example `https://cdn.picomm.in/media/<asset_id>/<file-name>`). It is never a signed or expiring URL (Meta, RCS and scheduled sends must fetch it without auth). A file is never replaced in place: a changed creative is uploaded as a new asset with a new URL. Templates store this URL as their media and as the default for the media URL variable.

Validity (expiry):
R-6: Valid-until is a date picker bounded to tomorrow and today plus 24 months, with presets 30 days, 90 days, 6 months, 12 months. New uploads and generations default to 12 months.
R-7: Owners are warned 14 days and 3 days before expiry; the card shows an "Expires in N days" badge inside 14 days; Extend to 12 months (card menu) sets valid-until to 12 months from today.
R-8: On its valid-until date the asset leaves the library: it no longer appears in Assets or in any picker. Its public URL keeps serving for 30 days so templates and sends already using it do not break, then the file is deleted. Templates that use an expired asset show a warning to replace it (T1). To use the creative again, the merchant uploads it again.
R-9: Provider-side media clocks (for example Meta's 30-day media id) are internal and refreshed automatically; they are never shown as expiry.

Storage:
R-10: Quota 10 GB per tenant by default (plan tiers set with billing). Assets shows a warning banner at 80% and again at 95%. At 100% new uploads and generations are blocked with a message to free space; sends are never blocked.
R-11: An upload that would exceed the quota is refused before it starts, showing the space left.

Tags:
R-12: Tag input shows a dropdown of existing tags with usage counts, filtered as you type; Enter or click picks; a new value shows "Create tag <x>". Tags are lowercased and hyphenated; max 10 tags per asset, 32 characters each.

Upload:
R-13: Upload is channel-agnostic: accepts JPG, JPEG, PNG, GIF up to 5 MB; MP4, MPEG, WebM up to 16 MB; PDF up to 100 MB (the largest cap any channel accepts). Anything else is rejected with the reason and the allowed formats. Image and video dimensions (and video duration) are read; each file shows its channel fit before upload.

Generate (AI images):
R-14: Entry points: Generate on Assets opens "Generate images". The same panel is the "Generate with AI" source in every builder media field, with formats narrowed to that slot (T1.1 WhatsApp: 1.91:1 and 1:1; T1.2 RCS: the card shape's preset). Images only.
R-15: Inputs, in this order: Channel format first (WhatsApp image header 1.91:1 1200 x 628, Square 1:1 1080 x 1080, RCS card 2:1 1440 x 720, RCS card 3:1 1440 x 480, RCS card 3:4 768 x 1024), with a hint naming its spec and the channels it fits; then "Describe the image", with starter suggestions; Cmd or Ctrl + Enter runs it.
R-16: On-brand is on by default, names the brand and summarises what it applies (palette swatches, style, mood, logo corner); off gives a neutral look. The assembled prompt is not shown here: it is internal, read-only, and built from the description, the format, the saved kit and fixed guardrails (T3 defines how; the Brand kit Prompt reference shows it). Images are text-free: offer copy stays in the message.
R-17: Generate returns 4 candidates at the format's exact pixel size, with placeholders while it runs; Regenerate replaces them. If inputs change and it is run again, a late result from the earlier run is discarded.
R-18: Each candidate is cropped to the format's size and compressed to fit the size limit of every channel the format is for (RCS formats under 2 MB, WhatsApp under 5 MB), so it fits its channels as soon as it is saved.
R-19: Use on a candidate saves only that image to the library as an AI asset: named from the description and format, with the AI badge, the description, the exact prompt sent and the On-brand state stored with it (for audit and support, not shown to the merchant), the dialog's tags (default "ai-generated") and valid-until (default 12 months), a public URL, and its origin (Assets, or the builder's surface). On Assets the dialog stays open so several can be added, with a confirmation for each; in a builder the image is also attached to the slot.
R-20: Limits: 100 generations per tenant per month (each Generate or Regenerate is one, returning 4 candidates). At the limit Generate is disabled with the date it resets. A failed generation shows an error with Try again and does not count. A pick that would exceed storage is refused with a message to free space; at 100% storage Generate is disabled (R-10).

Origin and performance:
R-21: Media uploaded or generated anywhere in the product (Channel Templates, Journeys, Broadcasts, WhatsApp Flows) lands in this library with its origin.
R-22 (non-functional): Filtering updates the grid within 100 ms for up to a few thousand assets. Generation shows its 4 candidates within 30 s at p95.

## Acceptance criteria

AC-1 (verifies R-2): Filters combine
Given I filter Tag = festive and Fits = RCS
Then only festive assets that fit RCS are shown
And the stats strip still shows library totals

AC-2 (verifies R-3, R-13): Channel fit is visible
Given a 4.3 MB JPEG in the library
Then its card shows WhatsApp as fitting and RCS as not, with "over the 2 MB limit" on hover

AC-3 (verifies R-5): Public link
Given any asset
When I choose Copy public link
Then an HTTPS link on our media domain is on my clipboard

AC-4 (verifies R-6): Validity defaults and bounds
Given I open Upload
Then valid-until defaults to 12 months from today
And dates beyond 24 months cannot be chosen

AC-5 (verifies R-7, R-8): Expiring and expired assets
Given an asset that expires in 4 days
Then its card shows "Expires in 4 days" and Extend to 12 months in the card menu sets valid-until to 12 months from today
And once its valid-until date has passed, it is no longer in the Assets grid or in any media picker
And a template already using it shows a warning that its link works only until <date + 30 days>

AC-6 (verifies R-10, R-11, negative): Quota
Given storage is at 100%
Then Upload and Generate are disabled with a message to free space
And existing templates still send

AC-7 (verifies R-12): Tag dropdown
Given the tag "festive" exists on 3 assets
When I type "fes" in the tag input
Then "festive (3 assets)" is offered and selecting it adds the existing tag

AC-8 (verifies R-13, negative): Unsupported file
Given I drop a .webp or a 20 MB MP4
Then it is rejected with the reason and nothing is uploaded

AC-9 (verifies R-21): Media from elsewhere
Given I upload an image in a Journeys WhatsApp node
Then it appears in Assets with "via Journeys"

AC-10 (verifies R-4): Delete is confirmed
Given I choose Delete
Then a confirmation explains the link keeps serving for 30 days
And cancelling keeps the asset

AC-11 (verifies R-15, R-16): Format first, brand visible
Given I click Generate on Assets
Then Channel format is the first field and Describe the image the second
And On-brand is on, names my brand, shows my palette and says in plain words what it applies
And the prompt sent to the model is not shown

AC-12 (verifies R-17, R-18, R-19): Only the picked image is saved
Given I choose "RCS card 3:1", describe "Bold flash-sale background" and click Generate
Then 4 candidates at 1440 x 480 are shown
When I click Use on one
Then only that image is added to Assets, 1440 x 480, under 2 MB, with the AI badge, the "ai-generated" tag and valid-until 12 months from today
And it fits RCS
And the dialog stays open

AC-13 (verifies R-14): Generate from a builder
Given a WhatsApp template with header format IMAGE
When I choose Generate with AI in the header media field
Then only the WhatsApp presets (1.91:1 and 1:1) are offered
And the image I pick is attached to the header and appears in Assets with "via Channel Templates"

AC-14 (verifies R-20, negative): Generation limits
Given my tenant has used 100 generations this month
Then Generate is disabled with the date the limit resets
And given a generation fails, an error with Try again is shown and the month's count does not change

Rules:
- Public asset URLs are never signed or time-limited.
- Expired assets leave the library at once; their link serves for 30 more days, then the file is deleted.
- Quota never blocks sending.
- Only picked candidates are stored; unpicked candidates are discarded.

## Dependencies and assumptions

- T1 (the media field checklist uses the same specs), T3 (On-brand generation), T5 (other surfaces write here).
- Quota tiers by plan are set with billing; 10 GB is the default.

## Design and references

- [Attach: Assets with stats and Storage]
- [Attach: asset card with channel chips, public link and expiry badge]
- [Attach: Upload dialog with rejected file, channel fit and tag dropdown]
- [Attach: Generate images dialog with Channel format, description, On-brand and 4 candidates]
````
