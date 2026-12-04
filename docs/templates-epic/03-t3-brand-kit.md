# PICOM-7683 (edit: replace Summary and Description) - T3: Brand kit section

### Summary

```
T3: Templates: Brand kit section
```

### Description

````markdown
## User story

As a merchant, I want to set my logo, colours and tone once, so that AI images and AI copy are on-brand by default, while the platform takes care of everything else that makes an image safe and usable on WhatsApp and RCS.

## Background and context

Today there is no brand context in the product: nothing keeps generated creative consistent with the merchant's brand, and there is no rule for how a logo and brand colours are used with an image model.

The Brand kit is a new section of Templates with three things the merchant owns: logo, colours and tone. Logo and colours govern on-brand image generation; tone is the Brand voice of AI copy. Everything else in an image prompt (style, composition, what must never appear) is a fixed platform prompt on our side, the same for every merchant, so the kit stays small and every image follows the same safety rules.

Research shaped the rules:
- Logos: the tools we reviewed place the logo as its own layer instead of having the model draw it (Canva, Adobe GenStudio and Express, Typeface, Pencil, Bannerbear); Braze's generator cannot take a logo at all; OpenAI's prompting guide recommends compositing approved parts back in for exact fidelity. Models distort letterforms, and Google's and OpenAI's output indemnities exclude trademark claims.
- Colours: in IMG.LY's vendor-run benchmark (26 models, last run 22 Oct 2026) the best colour-fidelity score was 4.1 out of 5 and 16 models scored below 3, so no model reproduces brand hex reliably. Put hex with a role in the prompt and check colour difference after generation.
- Models (Dec 2026): Google Nano Banana 2.1 suits our fixed photographic style; Adobe Firefly Image 5 where IP indemnity is required. Imagen 4 is shut down on the Gemini API (17 Aug 2026) and Gemini 2.5 Flash Image shuts down on 15 Mar 2027. Which model runs is internal and is not shown to merchants, as in AI Assist.

## Scope

In:
- Brand kit editor: brand name and wordmark, logo (file, placement, size), palette with roles, tone of voice.
- The fixed platform image prompt, and how On-brand adds the kit to it in generation (T2).
- Tone as the Brand voice default in AI Assist (T1).
- Governance explainer, live preview, prompt reference.
- Image generation through one model adapter, and the post-generation checks (text and logo detection, colour difference).

Out:
- Multiple brand kits per tenant, approval workflow for kit changes (later).
- Merchant-set imagery style, style keywords, "never include" lists, fonts and tagline (the platform prompt fixes style and exclusions).
- Showing model names to merchants.

## Requirements

Editor:
R-1: Identity: brand name (used in the image prompt and the On-brand label) and wordmark (used when there is no logo file).
R-2: Logo: transparent PNG at least 512 px on its longest side, or SVG. Other file types are rejected with "Use a transparent PNG or an SVG logo"; a smaller PNG is rejected with its size. Placement: top left, top right, bottom left, bottom right. Size: 10% to 30% of the image's short side.
R-3: Palette: up to 6 colours, most important first; hex validated (invalid hex rejected, 3-digit hex expanded); each colour shows its prompt role (primary / background, secondary, accent, highlight).
R-4: Brand voice: tone of voice, one of Warm, concise, upbeat; Professional and trustworthy; Playful and bold; Premium and minimal; Urgent and direct. It is the default "Brand voice" in every builder's AI Assist (T1). It is never sent to the image model.
R-5: Unsaved changes are flagged. Save kit and Discard changes are enabled only when there are changes; Discard changes returns the editor to the last saved kit. Only a saved kit feeds generation and AI copy. The live preview and prompt reference show the kit as edited, so a change can be checked before it is saved.

Image generation (shown on the page, enforced in generation):
R-6: Platform prompt: fixed, the same for every merchant, and not editable. [PURPOSE] the channel format and size; [SUBJECT] the merchant's description, with important objects at least 8% from every edge; [STYLE] editorial photographic scene, soft natural light, shallow depth of field, clean uncluttered composition; [HARD CONSTRAINTS] no text, letters, numbers, typography, logos, brand marks, watermarks, currency symbols, banknotes, coins, credit cards, QR codes or app screens, and offer copy and prices never in the image. The same list is sent as the negative prompt where the model supports one. Changing it is a platform release, not a merchant setting.
R-7: With On-brand on, the kit is added to the platform prompt: the brand name; each palette colour with its role, with only these allowed as dominant tones; and the logo corner kept plain ([COMPOSITION]).
R-8: The logo is never sent to the model. It is composited after generation in the chosen corner at the chosen size, with clear space of 25% of the logo height, inside the area every channel crop keeps; a light or dark version is chosen for at least 3:1 contrast; never stretched, rotated or recoloured.
R-9: With On-brand off: no brand name, a neutral palette and no logo; the platform prompt still applies.
R-10 (backend): After generation, reject images where OCR finds text or a logo detector finds a mark, and measure dominant colours against the palette (colour difference) before showing candidates.

Reference:
R-11: Prompt reference: for an editable brief and a chosen channel format, show the exact prompt and negative list the kit produces, in sections [PURPOSE] [SUBJECT] [STYLE] [PALETTE] [COMPOSITION] [HARD CONSTRAINTS], with Copy prompt. This is the only place the assembled prompt is shown; Generate does not show it (T2).
R-12 (backend): Generation runs behind one model adapter, so the model can change per merchant without UI changes. Default: Google Nano Banana 2.1; Adobe Firefly Image 5 for merchants who need IP indemnity. Do not build on Imagen 4 or Gemini 2.5 Flash Image. No model name is shown in the UI.
R-13: Live preview: three generated scenes at real channel sizes (WhatsApp header, Square, RCS 2:1) that re-compose as palette, logo, placement and size change.

## Acceptance criteria

AC-1 (verifies R-3, negative): Hex validation
Given I add "#12" to the palette
Then it is rejected
And "#2563EB" is added with its role

AC-2 (verifies R-5): Only saved kit applies
Given I change the palette but do not save
When I generate an asset with On-brand on
Then the candidates use the previously saved palette

AC-3 (verifies R-5): Discard changes
Given I change the palette
Then "Unsaved changes" is shown and Save kit and Discard changes are enabled
When I click Discard changes
Then the editor shows the last saved kit and both buttons are disabled

AC-4 (verifies R-7, R-8, R-11, R-13): Logo placement
Given I upload a logo and set placement Top right, size 20%
Then the live preview shows the logo top right at that size
And the prompt reference tells the model to keep the top-right corner plain

AC-5 (verifies R-7, R-11): Palette in the prompt
Given a palette of five colours
Then the prompt reference lists each hex with its role under [PALETTE]

AC-6 (verifies R-4): Tone is for copy only
Given the saved tone is "Professional and trustworthy"
When I click Generate in a builder's AI Assist with Brand voice selected
Then the options are written in that tone
And the image prompt reference contains no tone or mood

AC-7 (verifies R-6): Platform prompt is fixed
Given any saved kit
Then the prompt reference's [STYLE] and [HARD CONSTRAINTS] are the platform text
And the Brand kit has no field to change them

AC-8 (verifies R-9): On-brand off
Given I turn On-brand off in Generate
Then the On-brand line reads "Neutral look: no palette, logo or brand style applied"
And the candidates carry no logo
And the prompt stored with a picked image has no brand name, palette or logo instructions

AC-9 (verifies R-12): Model never shown
Given I open the Brand kit page or Generate
Then no model name appears

AC-10 (verifies R-2, negative): Logo file checks
Given I drop a JPG logo
Then it is rejected with "Use a transparent PNG or an SVG logo"
And a 300 x 120 PNG is rejected as too small, with its size

Rules:
- Merchants set only logo, colours and tone; the platform prompt is fixed.
- The image model never draws the merchant's logo.
- Offer copy and prices are never put in images; they live in the message.
- Only a saved kit is used by generation and AI copy.
- Model names are not shown to merchants.

## Dependencies and assumptions

- Feeds T2 (generation) and T1 (Brand voice).
- Model defaults are as of Dec 2026, reviewed each quarter, and confirmed with a bake-off on our own briefs.

## Design and references

- [Attach: Brand kit editor with identity, logo placement, palette roles and Brand voice]
- [Attach: How the Brand kit governs generation and Prompt reference]
````
