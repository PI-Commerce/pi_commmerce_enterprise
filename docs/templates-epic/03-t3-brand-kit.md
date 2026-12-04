# PICOM-7683 (edit: replace Summary and Description) - T3: Brand kit section

### Summary

```
T3: Templates: Brand kit section
```

### Description

````markdown
## User story

As a merchant, I want a Brand kit that clearly states how it controls AI generation when On-brand is on, how my logo and colours are used and what prompt it produces, so that generated creative is on-brand by default and I can trust it.

## Background and context

Today there is no brand context in the product: nothing keeps generated or previewed creative consistent with the merchant's brand, and there is no rule for how a logo and brand colours are used with an image model. The Brand kit is a new section of Templates that holds this context and governs every on-brand generation.

Research shaped the rules:
- Logos: the tools we reviewed place the logo as its own layer instead of having the model draw it (Canva, Adobe GenStudio and Express, Typeface, Pencil, Bannerbear); Braze's generator cannot take a logo at all; OpenAI's prompting guide recommends compositing approved parts back in for exact fidelity. Models distort letterforms, and Google's and OpenAI's output indemnities exclude trademark claims.
- Colours: in IMG.LY's vendor-run benchmark (26 models, last run 22 Oct 2026) the best colour-fidelity score was 4.1 out of 5 and 16 models scored below 3, so no model reproduces brand hex reliably. Put hex with a role in the prompt, use palette controls where they exist, check colour difference after generation, and draw exact brand hex only in elements we render.
- Models (Dec 2026): Google Nano Banana 2.1 for photographic scenes; OpenAI GPT Image 2.6 for cut-outs and exact sizes; Recraft V4.1 for flat illustration with palette control; Adobe Firefly Image 5 where IP indemnity is required. Imagen 4 is shut down on the Gemini API (17 Aug 2026) and Gemini 2.5 Flash Image shuts down on 15 Mar 2027. Which model runs is internal and is not shown to merchants, as in AI Assist.

## Scope

In:
- Brand kit editor fields: identity, logo (file, placement, size), palette with roles, imagery style, tone, style keywords, never include.
- Governance explainer, live preview, prompt reference.
- How On-brand applies the saved kit in generation (T2) and Brand voice in AI copy (T1).
- Image generation through one model adapter with a default model per imagery style, and the post-generation checks (text and logo detection, colour difference).

Out:
- Multiple brand kits per tenant, approval workflow for kit changes (later).
- Fonts and text drawn on images (images are text-free; offer copy lives in the message).
- Showing model names to merchants.

## Requirements

Editor:
R-1: Identity: brand name, wordmark (used when there is no logo file), tagline. Brand name and tagline go to AI copy as context with the tone (R-5).
R-2: Logo: transparent PNG at least 512 px on its longest side, or SVG. Other file types are rejected with "Use a transparent PNG or an SVG logo"; a smaller PNG is rejected with its size. Placement: top left, top right, bottom left, bottom right. Size: 10% to 30% of the image's short side.
R-3: Palette: up to 6 colours, most important first; hex validated (invalid hex rejected, 3-digit hex expanded); each colour shows its prompt role (primary / background, secondary, accent, highlight).
R-4: Imagery style: Photographic scene, Cut-out product, Flat illustration (each with a one-line explanation).
R-5: Tone of voice (also the default "Brand voice" in every builder's AI Assist), style keywords, and a "Never include" list that becomes the negative prompt.
R-6: Unsaved changes are flagged. Save kit and Discard changes are enabled only when there are changes; Discard changes returns the editor to the last saved kit. Only a saved kit feeds generation and AI copy. The live preview and prompt reference show the kit as edited, so a change can be checked before it is saved.

Governance (shown on the page, enforced in generation):
R-7: With On-brand on: each palette colour is written into the prompt with its role and only these may be dominant; exact brand hex is guaranteed only where we draw it (cut-out backdrops, overlays).
R-8: The logo is never sent to the model. It is composited after generation in the chosen corner at the chosen size, with clear space of 25% of the logo height, inside the area every channel crop keeps; a light or dark version is chosen for at least 3:1 contrast; never stretched, rotated or recoloured. The model is told to keep that corner plain.
R-9: Imagery style sets the [STYLE] line of the prompt and the default model (R-13); tone and keywords set the mood; Never include is added to the hard constraints on top of the platform baseline (no text, numbers, logos, currency, QR codes, app screens).
R-10: With On-brand off: neutral palette, no logo, no brand style; the baseline constraints still apply.
R-11 (backend): After generation, reject images where OCR finds text or a logo detector finds a mark, and measure dominant colours against the palette (colour difference) before showing candidates.

Reference:
R-12: Prompt reference: for an editable brief and a chosen channel format, show the exact prompt and negative list the kit produces, in sections [PURPOSE] [SUBJECT] [STYLE] [PALETTE] [COMPOSITION] [HARD CONSTRAINTS], with Copy prompt. This is the only place the assembled prompt is shown; Generate does not show it (T2).
R-13 (backend): Generation runs behind one model adapter, so the model can change per merchant without UI changes. Defaults by imagery style: Photographic scene, Google Nano Banana 2.1; Cut-out product, OpenAI GPT Image 2.6 (any size from 1:3 to 3:1, transparent backgrounds); Flat illustration, Recraft V4.1 (palette control, SVG output that can be recoloured exactly). Adobe Firefly Image 5 for merchants who need IP indemnity. Do not build on Imagen 4 or Gemini 2.5 Flash Image. No model name is shown in the UI.
R-14: Live preview: three generated scenes at real channel sizes (WhatsApp header, Square, RCS 2:1) that re-compose as palette, logo, placement and size change.

## Acceptance criteria

AC-1 (verifies R-3, negative): Hex validation
Given I add "#12" to the palette
Then it is rejected
And "#2563EB" is added with its role

AC-2 (verifies R-6): Only saved kit applies
Given I change the palette but do not save
When I generate an asset with On-brand on
Then the candidates use the previously saved palette

AC-3 (verifies R-6): Discard changes
Given I change the palette
Then "Unsaved changes" is shown and Save kit and Discard changes are enabled
When I click Discard changes
Then the editor shows the last saved kit and both buttons are disabled

AC-4 (verifies R-8, R-14): Logo placement
Given I upload a logo and set placement Top right, size 20%
Then the live preview shows the logo top right at that size
And the prompt reference tells the model to keep the top-right corner plain

AC-5 (verifies R-7, R-12): Palette in the prompt
Given a palette of five colours
Then the prompt reference lists each hex with its role under [PALETTE]

AC-6 (verifies R-10): On-brand off
Given I turn On-brand off in Generate
Then the On-brand line reads "Neutral look: no palette, logo or brand style applied"
And the candidates carry no logo
And the prompt stored with a picked image has no palette or logo instructions

AC-7 (verifies R-13): Model follows imagery style, never shown
Given imagery style Cut-out product
When I generate an image
Then the request goes to the cut-out default model
And no model name appears on the Brand kit page or in Generate

AC-8 (verifies R-2, negative): Logo file checks
Given I drop a JPG logo
Then it is rejected with "Use a transparent PNG or an SVG logo"
And a 300 x 120 PNG is rejected as too small, with its size

Rules:
- The image model never draws the merchant's logo.
- Offer copy and prices are never put in images; they live in the message.
- Only a saved kit is used by generation and AI copy.
- Model names are not shown to merchants.

## Dependencies and assumptions

- Feeds T2 (generation) and T1 (Brand voice).
- Model defaults are as of Dec 2026, reviewed each quarter, and confirmed per merchant with a bake-off on our own briefs.

## Design and references

- [Attach: Brand kit editor with logo placement and palette roles]
- [Attach: How the Brand kit governs generation and Prompt reference]
````
