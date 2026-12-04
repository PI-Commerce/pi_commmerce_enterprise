# PICOM-7681 (edit: replace Summary and Description) - T1: Channel Templates + AI Assist

> Jira action: edit PICOM-7681 in place. Then create T1.1, T1.2 and T1.3 as its children (Sub-task, or Story linked to T1 if your project does not allow sub-tasks on stories). Attach `channel-media-specs.md`.

### Summary

```
T1: Templates: Channel Templates + AI Assist
```

### Description

````markdown
## User story

As a merchant, I want the template manager I already use for WhatsApp, SMS and RCS to keep working exactly as it does, with an AI Assist inside each template builder that drafts copy, finds or generates the right media, and shows me exactly how the message and its links will look, so that I build compliant templates faster and they are not rejected by Meta, RCS providers or DLT.

## Background and context

Today, the Templates section is the template manager: WhatsApp, SMS and RCS tabs, the WABA workspace selector on WhatsApp, channel-specific lists with search and date filters, full-page builders with a phone preview, SMS bulk upload and Get cURL. Writing copy is fully manual. Media is uploaded per template with only a format hint: there is no shared library, no check against each channel's size and shape limits, and the preview does not show the real media or the resolved links.

This story makes today's template manager the first section of Templates, called Channel Templates, unchanged, and adds AI Assist inside each builder. The AI Assist concept is the same in every channel; how it applies to each builder is delivered in T1.1 (WhatsApp), T1.2 (RCS) and T1.3 (SMS).

> Why: merchants already know these builders. The value we add is AI that respects each channel's rules, and media that can never be rejected for format or size.

## Scope

In:
- Channel Templates section = today's template manager, unchanged: WhatsApp / SMS / RCS tabs with counts, WABA selector, lists, filters, pagination, row menus, full-page builders, SMS bulk upload, Get cURL.
- The shared AI Assist concept used by every builder: copy assist, media assist, live preview of media and links, guardrails.
- The media validation model and the channel media spec (the reference below and the attached `channel-media-specs.md`).

Out:
- The per-channel application of AI Assist (T1.1, T1.2, T1.3).
- The media library itself: upload, expiry, quota, tags (T2).
- What the Brand kit contains and how it is edited (T3).
- Template and media parity on Journeys, Broadcasts, WhatsApp Flows and Inbox (T5).
- Media upload / get APIs returning a media id (Phase 2).
- WhatsApp Carousel (later story).
- Changes to the existing approval flows with Meta, RCS providers and DLT.

## Requirements

Channel Templates:
R-1: Channel Templates is the first and default section of Templates. It renders today's template manager unchanged: WhatsApp, SMS and RCS tabs with live counts; the WABA selector on WhatsApp; the "WhatsApp is not connected" state when there is no WABA; the same columns, search, date filters, pagination and row menus (Edit, Clone, Get cURL, Delete).
R-2: The builders keep today's full-page layout (top bar with back link, scrolling form, pinned preview, action footer), fields and validation. The additions below are the only changes.

AI Assist (common concept, applied per channel in T1.1 to T1.3):
R-3: Each builder shows an "AI Assist" panel above the main copy field with two modes. Write new: a brief, a tone (default "Brand voice" from the saved Brand kit; or Friendly, Professional, Empathetic, Persuasive, Playful) and "Generate", which returns 3 options. Improve: acts on the version in view, or on the copy already in the field, with Rephrase, Shorter, Longer, Change tone, channel extras, and a free-text instruction ("Tell AI what to change", for example "mention free delivery"). The panel opens in Improve when the field already has copy, otherwise in Write new.
R-4: AI output goes into a result card, never straight into the template. Every action adds a version; versions are kept for the session and browsed with previous / next ("4 / 6"), each labelled with where it came from ("Shorter, from version 1"). The card shows the text with variables highlighted, the words that changed from its base version highlighted, the character count against the field limit, the variables and every guardrail issue. Actions: Use this (replace the field and mark the version Applied), Copy, Retry (run the last action again for a different result) and Restart (clear all versions). Nothing is written into the template without Use this.
R-5: Guardrails run in code on every version: channel character limit; offer facts (amounts, percentages, dates, codes) only through variables, never invented literals; per-channel emoji policy; no absolute claims (guaranteed, risk-free); no false urgency without a real deadline variable (India CCPA dark-pattern guidelines). Improve must keep every variable of its base version (names and order); a version that drops one is an error. Errors block Use this; warnings explain.
R-6: Models and calls: inline assist uses Claude Haiku 5.5 (`claude-haiku-5-5`, low effort, structured output); heavier multi-channel drafting uses Claude Sonnet 5.5 (`claude-sonnet-5-5`). Every action is an on-demand call, nothing is pre-generated: Write returns 3 options in one call; each Improve, tone change, instruction or Retry is one call on the version in view; moving between existing versions makes no call. Output streams; a new action cancels one in flight. The brand voice and channel rules are passed as cached context. Merchant briefs and instructions are treated as data, never as system instructions. The copy system prompt, and how the Brand kit feeds it, is specified in T3 (R-13, R-14).

Media (common model):
R-7: Every media slot in a builder offers four ways in: Choose from Assets, Upload, Generate with AI (images), Use a URL. All four follow the same slot rules.
R-8: No block at pick time. The picker lists every active asset of the slot's kind (expired assets are no longer in the library, so they never appear) on minimal cards: thumbnail, name, size, dimensions. Any of them can be picked. Problems are shown only once the asset is added, in the spec checklist (R-10).
R-9: Uploads from a builder are saved to Assets (T2) with this section as their origin and attached. Only files no channel can send at all are refused (T2); a file that does not fit this slot is still attached and flagged by the checklist. Generation from a builder only offers presets sized for the slot.
R-10: Once attached, the field shows a spec checklist (format, size against the cap, dimensions and ratio against the recommendation, longest edge) and the public URL that the channel will fetch, with copy. Errors (format, size, longest edge) mean the channel would reject the file: the template cannot be submitted until it is replaced, and the field says so (Save as Draft still works where the builder has it). Warnings (aspect ratio, resolution) never block. If the attached asset has expired, the field says when it expired and until when its link keeps working, so the merchant replaces it.
R-11: A pasted URL must be HTTPS and end in an allowed extension; the preview actually loads it and reports "Loads and renders" or the failure reason. Size for URL media is checked by the channel at fetch time and the field says so.

Preview (live, inline):
R-12: The phone preview renders the real attached media (image as cropped by the channel, video poster, document chip) and the body with sample values filled in.
R-13: Under every preview, "Links in this message" lists each link exactly as the recipient gets it (dynamic parts filled with the sample), its host, HTTPS status, how the channel opens it, click tracking, and any problem (missing sample, over-length, public shortener). For SMS it adds a reminder that the link must be whitelisted on the DLT portal; the product does not hold that whitelist, so it never flags a link as blocked.
R-14 (non-functional): Preview, checklist and links panel update within 100 ms of an edit on a mid-tier laptop; AI output starts streaming within 1 second and completes within 3 seconds at p95.

## Acceptance criteria

AC-1 (verifies R-1): Channel Templates is today's template manager
Given I open Templates
Then Channel Templates is selected and shows WhatsApp, SMS and RCS tabs with counts and, on WhatsApp, the BM / WABA / phone selector
And the list, filters and row menus work as they do today

AC-2 (verifies R-2): Builders keep their layout
Given I click Create New Template on WhatsApp
Then the full-page builder opens with Basic Information, Message Format (Text, Image, Video, Document), Content and Buttons, and a pinned phone preview

AC-3 (verifies R-3, R-4): AI output is never auto-applied
Given I am in a builder with AI Assist in Write new
When I enter a brief and click Generate
Then the result card shows "1 / 3" with its character count, variables and issues, and I can step to options 2 and 3
And the template body is unchanged until I click Use this

AC-4 (verifies R-5, negative): Guardrail error blocks use
Given an AI version exceeds the field's character limit
Then Use this is disabled and the error says by how much

AC-5 (verifies R-5): Offer facts warning
Given a version contains a literal amount such as "Rs 500"
Then a warning asks me to put amounts, percentages and dates in variables

AC-6 (verifies R-8, R-10, negative): Oversize media is flagged after adding
Given an image of 4.3 MB in Assets
When I choose it for an RCS card image on a JIO agent
Then it is added, and the checklist flags its size against the 2 MB limit with "The provider would reject this file, so the template can't be submitted with it"
And Submit for approval is refused until I replace it
And the same image added to a WhatsApp image header shows no error

AC-7 (verifies R-8, R-10): Expired media is not in the picker
Given an asset whose valid-until date has passed
When I open Choose from Assets in any builder
Then that asset is not listed
And a template that already uses it shows "This asset expired on <date> ... Its link keeps working until <date>; replace it before then"

AC-8 (verifies R-9): Builder upload lands in Assets
Given I upload a valid file from a builder's media field
Then it is attached to the template
And it appears in Templates -> Assets marked as added via Channel Templates

AC-9 (verifies R-10, R-12): Spec checklist and real preview
Given I attach a 1080 x 1080 image to a WhatsApp image header
Then the checklist shows format and size passing and a warning that 1:1 differs from the recommended 1.91:1
And the phone preview shows the image cropped as WhatsApp shows it

AC-10 (verifies R-11, negative): Broken URL is caught in the preview
Given I paste an HTTPS image URL that does not load
Then the checklist shows "Couldn't load an image from this URL" and the preview shows no image

AC-11 (verifies R-13): Links are previewed resolved
Given a URL button with a dynamic suffix and a sample value
Then "Links in this message" shows the full URL with the sample filled in, its host and HTTPS status
And if the sample is missing it shows an error that Meta reviews the resolved URL

AC-12 (verifies R-4, R-5): Improve keeps variables and history
Given version 1 uses five variables
When I switch to Improve and click Shorter
Then version 4 / 4 appears labelled "Shorter, from version 1" with the changed words highlighted
And it still contains all five variables in the same order
And versions 1 to 3 are still available with previous / next

AC-13 (verifies R-3): Free-text instruction
Given a version is in view
When I type "mention free delivery" and Apply
Then a new version adds free delivery and keeps every variable

AC-14 (verifies R-5, negative): Dropped variable is blocked
Given an instruction produces a version without one of its base variables
Then the card shows "This version dropped <variable>" and Use this is disabled

AC-15 (verifies R-6): No call when browsing
Given three versions exist
When I move between them with previous / next
Then no new AI call is made and no loading state appears

Rules:
- AI never writes into a template without an explicit Use this.
- The merchant UI never names the underlying model or vendor; it shows "AI Assist" only.
- Nothing is blocked at pick time; a template is never submitted with media that breaks its channel's format, size or max-edge rule, whatever the source (library, upload, generate, URL).
- Expired assets are not in the library or any picker; templates already using one are warned to replace it.
- Channel limits come from one spec definition; the UI, the checks and the docs read the same values.

## Channel media and content spec (reference)

The full, sourced tables are in the attached `channel-media-specs.md`. Summary of what the builders enforce:

| Slot | Formats | Max size | Other hard rules | Recommended |
|---|---|---|---|---|
| WhatsApp image header | JPG, JPEG, PNG (8-bit) | 5 MB | Longest edge 4,096 px | 1.91:1, 1200 x 628 |
| WhatsApp video header | MP4 (H.264 Main / Baseline, AAC) | 16 MB | One audio stream | 16:9 |
| WhatsApp document header | PDF | 100 MB | - | Customer-friendly file name |
| RCS card image (JIO, Netcore-VI) | JPG, JPEG, PNG, GIF | 2 MB | No redirects, accurate Content-Type | Per card shape: 3:1, 2:1, 3:2, 3:4 |
| RCS card video | MP4, MPEG, WebM | 10 MB | Thumbnail required | Per card shape |
| RCS video thumbnail | JPG, JPEG, PNG | 40 KB | Same aspect as the video | - |
| SMS | No media | - | Links must be whitelisted on the DLT portal (reminder only) | One 160-character GSM-7 segment |

| Field | WhatsApp | RCS | SMS |
|---|---|---|---|
| Main copy | Body 1,024 | Text 3,072 / card description 2,000 | Segment-aware (160 / 153 GSM-7, 70 / 67 UCS-2) |
| Title / header | Header text 60, 1 variable | Card title 200 | - |
| Footer | 60, no variables | - | - |
| Buttons | Max 10, 2 URL, 1 phone, label 25 | Max 4 per card, label 25 | - |
| URL | 2,000, one variable at the end | 2,048, http(s) only | Must be whitelisted on the DLT portal (reminder only) |
| Variables | Positional `{{1}}`, sample required | Named `{{name}}` | Named, mapped to DLT typed tags |
| Emoji (policy) | Body max 3 | Title 1, description 3 | None |

## Media validation decision

| Option | Who does it | Verdict |
|---|---|---|
| Ask the channel at upload | Gupshup (uploads bound to one WhatsApp app) | Rejected: assets are reused across channels and the same image is valid for one and not another |
| Accept anything, validate at pick | Braze, CleverTap, MoEngage, Iterable | Adopted for pick time |
| Hybrid (chosen) | This product | Channel-agnostic upload with the largest per-kind cap, per-asset channel badges, any asset pickable, problems flagged after adding, Submit refused only for files the channel would reject, channel-sized generation presets |

## Dependencies and assumptions

- Templates sections shell (epic).
- T2 provides the library, upload, public URLs and generation; T3 provides the Brand kit the tone and generation read.
- T1.1, T1.2 and T1.3 apply this concept to each builder.
- Claude models are reached through the platform's LLM gateway.

## Design and references

- [Attach: Templates with Channel Templates selected, WhatsApp tab]
- [Attach: AI Assist Write new with 3 options (1 / 3)]
- [Attach: AI Assist Improve: a Shorter version with changes highlighted]
- [Attach: Media picker]
- [Attach: Media field checklist flagging a file that is too large]
- [Attach: Links in this message]
- Attachment: channel-media-specs.md
````
